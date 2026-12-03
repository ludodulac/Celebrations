"""Restore only Gabriel's public welcome text; keep the prior draft encrypted."""
import copy
import json
import sys
import subprocess
from datetime import datetime, timezone
from pathlib import Path

CID = '102'
HOME = 'accueil-celebration-102'
DUP = 'page:a4f84ad6-e8d6-4680-844c-7f99259fa910'
TEXT_BLOCK = 'block-ecaef7eb-aab7-4596-99ff-13be5e3a556c'
OLD_NOTICE = 'block-d7d8d033-b4ec-468e-9432-d5b201986499'
TEXT = 'Célébration en cours de préparation... merci de patienter :)'
NOTICE = 'visible uniquement par les inscrits'
URL = 'https://www.ronde-des-archanges-universelle.eu/api/editor-publication?celebration=102'

def elements(value):
    if isinstance(value, dict):
        if 'kind' in value:
            yield value
        for child in value.values():
            yield from elements(child)
    elif isinstance(value, list):
        for child in value:
            yield from elements(child)

def check_text(section, expected):
    assert section.get('kind') == 'section'
    nested = list(elements(section))
    assert [item['kind'] for item in nested] == ['section', 'text']
    item = nested[1]
    assert item['text'].strip() == expected and item['rich'].strip() == expected
    assert not item.get('src') and not item.get('href')

def one(pages, key):
    matching = [p for p in pages if p['id'] == key]
    assert len(matching) == 1
    return matching[0]

def transform(state, now):
    candidate = copy.deepcopy(state)
    pub = candidate['published']
    assert pub['celebrationVisibility'][CID] == 'published'
    for is_live, container in ((False, candidate['drafts']), (True, pub['drafts'])):
        pages = container[CID]['pages']
        home = one(pages, HOME)
        duplicate = one(pages, DUP)
        assert home['name'] == 'Accueil de la célébration' and home['visibility'] == 'published'
        assert home['blocks'] == [] and not home.get('accessPolicy') and not home.get('privateManaged')
        assert duplicate['name'] == 'Accueil réservé' and str(duplicate['celebrationId']) == CID
        assert duplicate['accessPolicy']['mode'] == 'ALL_PRIVATE_TYPES'
        block = one(duplicate['blocks'], TEXT_BLOCK)
        notice = one(duplicate['blocks'], OLD_NOTICE)
        check_text(block, TEXT)
        check_text(notice, NOTICE)
        if is_live:
            assert len(duplicate['blocks']) == 2 and duplicate['visibility'] == 'published'
        home['blocks'] = [b for b in duplicate['blocks'] if b['id'] != OLD_NOTICE]
        pages.remove(duplicate)
    entry = pub['privatePageReleases'].pop(DUP)
    assert entry['pageId'] == DUP and str(entry['celebrationId']) == CID
    for extra in ('privateTranslationReleases', 'translationReleases'):
        assert DUP not in pub.get(extra, {})
    assert DUP not in json.dumps(candidate, ensure_ascii=False)
    candidate['version'] += 1
    candidate['publishedRevision'] += 1
    candidate['updatedAt'] = now
    candidate['publishedAt'] = now
    return candidate

def fetch_pages():
    response = subprocess.run(['node', '-e', '''
const res=await fetch(process.argv[1],{cache:'no-store',redirect:'manual',signal:AbortSignal.timeout(20000)});
if(!res.ok)throw Error('Public Gabriel status: '+res.status);
process.stdout.write(await res.text());
''', URL], check=True, stdout=subprocess.PIPE, timeout=25)
    data = json.loads(response.stdout)
    assert data['ok']
    return data['record']['pages']

def main():
    mode, folder = sys.argv[1:3]
    path = Path(folder)
    if mode == 'prepare':
        blob = json.loads((path / 'before.json').read_bytes())
        now = datetime.now(timezone.utc).isoformat(timespec='milliseconds').replace('+00:00', 'Z')
        candidate = transform(blob, now)
        old_pages = fetch_pages()
        assert one(old_pages, HOME)['blocks'] == []
        assert not any(p['id'] == DUP for p in old_pages)
        (path / 'public-before.json').write_text(json.dumps(old_pages, ensure_ascii=False), encoding='utf8')
        (path / 'd1-before.json').write_text('{}')
        doc = json.dumps(candidate, ensure_ascii=False, separators=(',', ':')).encode()
        assert len(doc) < 5_000_000
        (path / 'after.json').write_bytes(doc)
        print('Only the welcome message is eligible for public release; later draft content remains unpublished.')
    elif mode == 'verify':
        old_pages = json.loads((path / 'public-before.json').read_bytes())
        new_pages = fetch_pages()
        assert not any(p['id'] == DUP or p['name'] == 'Accueil réservé' for p in new_pages)
        home = one(new_pages, HOME)
        assert home['visibility'] == 'published'
        assert len(home['blocks']) == 1
        check_text(home['blocks'][0], TEXT)
        assert [p for p in new_pages if p['id'] != HOME] == [p for p in old_pages if p['id'] != HOME]
        print('Verified anonymous Gabriel welcome and unchanged remaining public pages.')
    else:
        raise ValueError('Unknown operation')

if __name__ == '__main__':
    main()
