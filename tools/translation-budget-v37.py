#!/usr/bin/env python3
"""Fail-closed rolling translation budget for V37. No Google credentials in Git."""
import argparse
import hashlib
import json
import os
import re
import subprocess
import sys
import time
import uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
REF = 'refs/heads/helpcentre-translation-budget'
FILE = 'translation-budget.json'
WINDOW = 32 * 24 * 60 * 60
LIMIT = 400_000
RUN_LIMIT = 50_000
TRANSLATOR = ROOT / 'tools/translate-v37.py'


def git(*args, input=None):
    return subprocess.run(['git', *args], cwd=ROOT, input=input, text=True,
                          stdout=subprocess.PIPE, check=True).stdout.strip()


def read_json(path):
    return json.loads(path.read_text(encoding='utf-8'))


def new_record(chars, now, kind, signature=''):
    return {'id': uuid.uuid4().hex, 'at': now, 'characters': chars,
            'kind': kind, 'signature': signature}


def validate(data, now):
    if not isinstance(data, dict) or data.get('version') != 1 or not isinstance(data.get('reservations'), list) or not data['reservations']:
        raise RuntimeError('Missing or invalid budget ledger; no requests allowed.')
    seen = set()
    previous = 0
    for row in data['reservations']:
        if not isinstance(row, dict) or set(row) != {'id','at','characters','kind','signature'}:
            raise RuntimeError('Invalid budget entry.')
        ident, at, chars = row['id'], row['at'], row['characters']
        if not isinstance(ident,str) or not re.fullmatch(r'[0-9a-f]{32}',ident) or ident in seen or type(at) is not int or not previous <= at <= now or type(chars) is not int or not 0 <= chars <= LIMIT:
            raise RuntimeError('Invalid budget entry or clock; no requests allowed.')
        kind, signature = row['kind'], row['signature']
        if (not seen and (kind != 'initial' or signature != '')) or (seen and (kind != 'run' or not re.fullmatch(r'[0-9a-f]{64}',str(signature)) or not 0 < chars <= RUN_LIMIT)):
            raise RuntimeError('Invalid budget event.')
        seen.add(ident)
        previous = at
    return data


def usage(data, now):
    validate(data, now)
    used = sum(r['characters'] for r in data['reservations'] if r['at'] > now-WINDOW)
    return used, max(0,LIMIT-used)


def allocation(plan, remaining):
    if plan < 0: raise RuntimeError('Invalid plan.')
    if plan == 0: return 0
    if plan > RUN_LIMIT or plan > remaining:
        raise RuntimeError(f'Blocked before API calls: plan {plan:,}; per-run cap {RUN_LIMIT:,}; rolling headroom {remaining:,}. Select fewer languages or wait.')
    # Retain a retry buffer, but never exceed the rolling or invocation caps.
    return min(RUN_LIMIT, remaining, plan + max(1000, (plan+3)//4))


def load():
    git('fetch','--no-tags','origin',REF)
    tip = git('rev-parse','FETCH_HEAD')
    return tip, validate(json.loads(git('show',f'{tip}:{FILE}')),int(time.time()))


def persist(data, parent, message):
    validate(data,int(time.time()))
    blob = git('hash-object','-w','--stdin',input=json.dumps(data,sort_keys=True,indent=2)+'\n')
    tree = git('mktree',input=f'100644 blob {blob}\t{FILE}\n')
    args = ['commit-tree',tree]
    if parent: args += ['-p',parent]
    commit = git(*args,'-m',message)
    # Non-force push: if another run records a reservation first, this fails.
    # Never continue on an ambiguous or rejected push.
    git('push','origin',f'{commit}:{REF}')
    return commit


def initialize(chars):
    if git('ls-remote','--heads','origin',REF):
        raise RuntimeError('Budget branch already exists. Never reset or recreate it.')
    data = {'version':1,'reservations':[new_record(chars,int(time.time()),'initial')]}
    persist(data,None,'Initialize Help Centre translation budget')
    print(f'Initial reservation: {chars:,} characters; rolling limit {LIMIT:,}.')


def chosen_languages(value):
    allowed = {row[0] for row in read_json(ROOT/'localisation/languages.json') if row[0] != 'en'}
    if value == 'published':
        manifest = read_json(ROOT/'content/i18n/manifest.json')
        codes = manifest.get('languages')
        if not isinstance(codes,list) or any(not isinstance(c,str) or c not in allowed or not (ROOT/'content/i18n'/f'{c}.json').is_file() for c in codes):
            raise RuntimeError('Invalid published language manifest.')
    else:
        codes = value.split(',')
        if any(c not in allowed for c in codes):
            raise RuntimeError('Select published or explicit comma-separated language codes; all is disabled.')
    return ','.join(sorted(set(codes)))


def signature(languages):
    # Fingerprint inputs, including existing caches. Stop repeated paid attempts
    # on identical inputs after failure or interruption unless explicitly retried.
    h = hashlib.sha256(languages.encode())
    paths = [TRANSLATOR,*sorted((ROOT/'content').glob('*.json')),
             *sorted((ROOT/'content/i18n').glob('*.json')),
             *sorted((ROOT/'localisation').glob('*.json'))]
    for p in paths:
        h.update(str(p.relative_to(ROOT)).encode()+b'\0'+hashlib.sha256(p.read_bytes()).digest())
    return h.hexdigest()


def plan(languages):
    env = os.environ.copy(); env.pop('GOOGLE_TRANSLATE_API_KEY',None)
    result = subprocess.run([sys.executable,str(TRANSLATOR),'--languages',languages,'--plan'],cwd=ROOT,env=env,text=True,stdout=subprocess.PIPE,check=True)
    print(result.stdout,end='',flush=True)
    matches = re.findall(r'^Total estimated request characters: ([0-9,]+) \(excluding retries\)$',result.stdout,re.M)
    if len(matches)!=1: raise RuntimeError('Could not verify the V37 plan; no requests allowed.')
    return int(matches[0].replace(',',''))


def run(value, preview=False, retry=False):
    languages = chosen_languages(value)
    if not languages:
        print('No published target languages.'); return
    fingerprint = signature(languages)
    count = plan(languages)
    if signature(languages)!=fingerprint: raise RuntimeError('Inputs changed during planning.')
    tip,data = load(); now=int(time.time()); used,remaining = usage(data,now)
    print(f'Rolling 32-day budget: {used:,} reserved / {LIMIT:,}; {remaining:,} remaining.',flush=True)
    reserve = allocation(count,remaining)
    if reserve and not retry and any(r['signature']==fingerprint for r in data['reservations']):
        print('Identical inputs already attempted. No requests sent. Use manual retry only after investigation.'); return
    print(f'Proposed reservation: {reserve:,} characters.',flush=True)
    if preview: return
    if os.environ.get('GITHUB_ACTIONS')!='true':
        raise RuntimeError('Paid execution is GitHub Actions only. Use preview locally.')
    if reserve:
        if not os.environ.get('GOOGLE_TRANSLATE_API_KEY'): raise RuntimeError('Missing GitHub Actions secret.')
        data['reservations'].append(new_record(reserve,now,'run',fingerprint))
        persist(data,tip,f'Reserve {reserve} translation characters')
        print('Reservation persisted on remote before API requests.',flush=True)
    if signature(languages)!=fingerprint: raise RuntimeError('Inputs changed after reservation; no requests sent.')
    env=os.environ.copy()
    if not reserve: env.pop('GOOGLE_TRANSLATE_API_KEY',None)
    # Zero-plan run only prunes stale keys/repairs manifest; no credential provided.
    subprocess.run([sys.executable,str(TRANSLATOR),'--languages',languages,'--max-characters',str(max(1,reserve))],cwd=ROOT,env=env,check=True)


def main():
    p=argparse.ArgumentParser(); sub=p.add_subparsers(dest='cmd',required=True)
    init=sub.add_parser('init'); init.add_argument('--used',required=True,type=int)
    sub.add_parser('status')
    for name in ('preview','run'):
        s=sub.add_parser(name);s.add_argument('--languages',default='published');s.add_argument('--retry',action='store_true')
    a=p.parse_args()
    if a.cmd=='init':
        if not 0<=a.used<=LIMIT:p.error('--used must be 0..400000; use 400000 if unsure or already at/above cap')
        initialize(a.used)
    elif a.cmd=='status':
        _,data=load(); used,remaining=usage(data,int(time.time()));print(f'Rolling 32-day reserved: {used:,} / {LIMIT:,}; {remaining:,} available.')
    else: run(a.languages,a.cmd=='preview',a.retry)

if __name__=='__main__':
    try: main()
    except (RuntimeError,ValueError,OSError,subprocess.CalledProcessError) as e:
        print(f'Budget guard stopped: {e}',file=sys.stderr);sys.exit(1)
