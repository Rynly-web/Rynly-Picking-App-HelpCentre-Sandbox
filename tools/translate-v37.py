#!/usr/bin/env python3
"""Generate separate exact-source translation dictionaries; never edit English CMS files."""
import argparse, json, os, re, sys, time, hashlib, urllib.request, urllib.parse, urllib.error, tempfile
from pathlib import Path
from html import escape
from html.parser import HTMLParser
ROOT=Path(__file__).resolve().parents[1]
BASE=ROOT/'localisation'; OUT=ROOT/'content/i18n'
FILES=('site','support','guides','faqs','sections')
def read(p): return json.loads(p.read_text(encoding='utf-8'))
def dump(p,v):
 p.parent.mkdir(parents=True,exist_ok=True)
 with tempfile.NamedTemporaryFile(mode='w',encoding='utf-8',dir=p.parent,delete=False) as f:
  json.dump(v,f,ensure_ascii=False,indent=2,sort_keys=True); f.write('\n'); tmp=f.name
 os.replace(tmp,p)
FIELDS=set(read(BASE/'fields.json'))
# Preserve URLs, addresses, numbers, product/marketplace names and quoted button labels.
PROTECTED=re.compile(r'https?://[^\s<>]+|[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}|\{\d+\}|\b(?:JS Tech Service Desk|Rynly|Sainsbury[’\']?s|Uber Eats|Deliveroo|Just Eat|Chop Chop|Zebra|Start picking|P2|Open the video directly|open the video directly)\b|(?:[‘“][^’”\n]+[’”])|\b\d+(?:[.,:/-]\d+)*\b',re.I)
# preserve line boundaries and typed list markers; translate each line once
LINE=re.compile(r'^(\s*(?:(?:[-*•]|\d+[.)])\s+)?)(.*?)(\s*)$')
def parts(s):
 for line in s.splitlines(keepends=True):
  ending=line[len(line.rstrip('\r\n')):]; core=line.rstrip('\r\n'); m=LINE.match(core)
  yield (m[1],m[2],m[3]+ending) if m else ('',core,ending)
def strings(v,key='',parent=''):
 if isinstance(v,dict):
  if v.get('published') is False: return
  for k,x in v.items():
   # items is a list of strings only for FAQ list blocks, otherwise records
   if k=='items' and isinstance(x,list) and all(isinstance(i,str) for i in x):
    yield from (i for i in x if i.strip())
   else: yield from strings(x,k,key)
 elif isinstance(v,list):
  for x in v: yield from strings(x,key,parent)
 elif isinstance(v,str) and key in FIELDS and v.strip(): yield v

def inventory():
 docs={k:read(ROOT/'content'/f'{k}.json') for k in FILES}
 if docs['site'].get('home',{}).get('showGuides') is False: docs['guides']=[]
 content=sorted(set(x for d in docs.values() for x in strings(d)))
 ui=sorted(set(read(BASE/'ui.json')))
 return content,ui
class Plain(HTMLParser):
 def __init__(self): super().__init__(convert_charrefs=True); self.out=[]
 def handle_data(self,data): self.out.append(data)
def encode(s,protect=True):
 # Do not protect UI link text itself, only the CMS guidance containing that link.
 if not protect: return escape(s)
 out=[]; start=0
 for m in PROTECTED.finditer(s):
  out.extend((escape(s[start:m.start()]),'<span class="notranslate">'+escape(m[0])+'</span>')); start=m.end()
 return ''.join(out)+escape(s[start:])
def decode(s):
 p=Plain(); p.feed(s); p.close(); return ''.join(p.out)
# Google Cloud Translation Basic v2. No cloud SDK or browser-side key needed.
# Replace protected segments with unique tokens before sending HTML. If a token
# is altered, omitted or duplicated, reject the response instead of guessing.
URL='https://translation.googleapis.com/language/translate/v2'
GOOGLE_CODES={'zh-Hans':'zh-CN'}
BATCH_CHARS=5000
class TranslationBudget:
 def __init__(self,limit): self.limit=limit; self.used=0
 def reserve(self,n):
  if self.used+n>self.limit: raise RuntimeError(f'Character cap reached ({self.used:,}/{self.limit:,}); retry in a new invocation after checking billing.')
  self.used+=n
BUDGET=None

def mask(s,protect=True):
 pattern=PROTECTED if protect else re.compile(r'\{\d+\}')
 markers={};out=[];start=0
 for i,m in enumerate(pattern.finditer(s)):
  token='RYNLYKEEP'+hashlib.sha256((s+str(i)).encode()).hexdigest()[:12].upper()+'END'
  if token in s: raise RuntimeError('Unexpected protected token collision')
  markers[token]=m[0]
  out.extend((escape(s[start:m.start()]),'<span translate="no" class="notranslate">'+token+'</span>'));start=m.end()
 return ''.join(out)+escape(s[start:]),markers

def unmask(value,markers):
 value=decode(value).strip()
 for token,original in markers.items():
  if value.count(token)!=1: raise RuntimeError('Translation changed a protected placeholder; no dictionary written. Review terminology or translate the affected entry manually.')
  value=value.replace(token,original)
 if not value or '\n' in value or '\r' in value: raise RuntimeError('Empty or multiline translated line; no dictionary written')
 return value

def translate_batch(lines,lang,protect=True):
 key=os.environ.get('GOOGLE_TRANSLATE_API_KEY')
 if not key: raise RuntimeError('Set GOOGLE_TRANSLATE_API_KEY in the environment.')
 encoded=[mask(x,protect) for x in lines]; count=sum(len(x[0]) for x in encoded)
 headers={'x-goog-api-key':key,'Content-Type':'application/json; charset=utf-8'}
 body=json.dumps({'q':[x[0] for x in encoded],'source':'en','target':GOOGLE_CODES.get(lang,lang),'format':'html','model':'nmt'},ensure_ascii=False).encode('utf-8')
 for attempt in range(4):
  if BUDGET is not None:BUDGET.reserve(count) # retries may also be billable
  try:
   with urllib.request.urlopen(urllib.request.Request(URL,body,headers),timeout=90) as res: data=json.load(res)
   break
  except urllib.error.HTTPError as e:
   if e.code not in (429,500,502,503,504) or attempt==3: raise RuntimeError(f'Google Cloud Translation HTTP {e.code}; check API, billing, key restrictions, quota and language. No key printed.') from None
   time.sleep(min(30,2**(attempt+1)))
  except urllib.error.URLError: raise RuntimeError('Google Cloud Translation network request failed; no key printed.') from None
 rows=data.get('data',{}).get('translations',[])
 if len(rows)!=len(lines): raise RuntimeError('Unexpected translation response length')
 return {s:unmask(row['translatedText'],markers) for s,row,(_,markers) in zip(lines,rows,encoded)}

def missing_lines(sources,cache):
 return sorted({b for s in sources if not isinstance(cache.get(s),str) or not cache[s].strip() for _,b,_ in parts(s) if b.strip()})
def batches(lines,category):
 batch=[];count=0
 for line in lines:
  protect=not(category=='ui' and line.lower()=='open the video directly')
  size=len(mask(line,protect)[0])
  if size>25000:raise RuntimeError('Single editorial line exceeds safe request length; split it in CMS or translate manually.')
  if not protect:
   if batch:yield batch,True;batch=[];count=0
   yield [line],False;continue
  if batch and (len(batch)>=40 or count+size>BATCH_CHARS):yield batch,True;batch=[];count=0
  batch.append(line);count+=size
 if batch:yield batch,True

def planned_chars(content,ui,old):
 return sum(len(mask(line,protect)[0]) for category,sources in [('content',content),('ui',ui)] for batch,protect in batches(missing_lines(sources,old.get(category,{})),category) for line in batch)

def generate(content,ui,lang,old):
 result={};
 for category,sources in [('content',content),('ui',ui)]:
  cache=old.get(category,{}) if isinstance(old,dict) else {}
  missing=[s for s in sources if not isinstance(cache.get(s),str) or not cache[s].strip()]
  # Reuse existing full-source entries, including reviewed manual translations.
  mapped={}
  for batch,protect in batches(missing_lines(sources,cache),category):mapped.update(translate_batch(batch,lang,protect))
  result[category]={s:cache[s] if s not in missing else ''.join(a+mapped.get(b,b)+c for a,b,c in parts(s)) for s in sources}
 return result

def publish_manifest(all_lang):
 ready=[x[0] for x in all_lang if x[0]!='en' and (OUT/f'{x[0]}.json').is_file()]
 dump(OUT/'manifest.json',{'languages':ready})
def main():
 global BUDGET
 p=argparse.ArgumentParser(); p.add_argument('--languages',default='pl,ro'); p.add_argument('--plan',action='store_true'); p.add_argument('--refresh',action='store_true'); p.add_argument('--max-characters',type=int,default=400000,help='Maximum encoded characters sent per invocation, including retries (not a monthly limit).');args=p.parse_args()
 if args.max_characters<1:p.error('Character cap must be positive')
 all_lang=read(BASE/'languages.json'); allowed={x[0] for x in all_lang if x[0]!='en'}
 langs=[x[0] for x in all_lang if x[0]!='en'] if args.languages=='all' else list(dict.fromkeys(x.strip() for x in args.languages.split(',')))
 if not langs or not set(langs)<=allowed:p.error('Unknown target language')
 content,ui=inventory();print(f'{len(content)} editorial strings; {len(ui)} UI strings; {len(langs)} target languages.')
 jobs=[]
 for lang in langs:
  path=OUT/f'{lang}.json';old=read(path) if path.exists() and not args.refresh else {}
  count=planned_chars(content,ui,old);print(f'{lang}: {count:,} estimated request characters');jobs.append((lang,path,old,count))
 total=sum(x[3] for x in jobs);print(f'Total estimated request characters: {total:,} (excluding retries)')
 if args.plan:return
 if total>args.max_characters:raise RuntimeError('Plan exceeds invocation character cap. Select smaller language batches or explicitly raise --max-characters after checking cost.')
 BUDGET=TranslationBudget(args.max_characters)
 for lang,path,old,count in jobs:
  value=generate(content,ui,lang,old);dump(path,value);publish_manifest(all_lang);print(f'{lang}: generated',flush=True)
 print(f'Characters reserved for API requests: {BUDGET.used:,}')
if __name__=='__main__':
 try:main()
 except (RuntimeError,ValueError) as exc:print(str(exc),file=sys.stderr);sys.exit(1)
