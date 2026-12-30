"""Writes dist/app/scriptable.txt, which the app fills with your login when you copy it, and the .scriptable files, which hold no login."""
import json, re
code = open('iphone/scriptable.js').read().replace('__SERVICES__', json.dumps(open('tracker/services.js').read()))
open('dist/app/scriptable.txt', 'w').write(code.replace('__HEAD__', 'Reelmark for the Scriptable app. Keep this script to yourself: the line below opens your Reelmark library.'))
url = re.search(r"const CLOUD = '([^']*)'", open('app/config.js').read()).group(1)
free = code.replace('__HEAD__', 'Reelmark for the Scriptable app. There is no login in this file, so it can be shared.').replace('__ACCOUNT__', json.dumps({'url': url}))
for name in ('Reelmark', 'Reelmark Netflix', 'Reelmark Prime'):
    json.dump({'always_run_in_app': False, 'icon': {'color': 'yellow', 'glyph': 'film'}, 'name': name, 'script': free, 'share_sheet_inputs': []}, open('dist/app/' + name.replace(' ', '-') + '.scriptable', 'w'))
