#!/usr/bin/env python3
"""Merge a family review result into public/data/verified.json.

  python3 tools/apply_review.py results.json     add approvals, list the fixes to make
  python3 tools/apply_review.py --revoke KEY...  un-approve items after editing them

Item keys: w:<word id>, e:<word id>:<n>, s:<sentence id>, v:<verb>|<pattern>|<subject>.
"""
import json, sys

PATH = 'public/data/verified.json'
approved = set(json.load(open(PATH))['approved'])

if sys.argv[1] == '--revoke':
    approved -= set(sys.argv[2:])
else:
    result = json.load(open(sys.argv[1]))
    fixes = result.get('fixes', [])
    fixed = {f['key'] for f in fixes}
    approved |= set(result.get('approved', [])) - fixed   # a fix request always wins
    print(f'{len(result.get("approved", []))} approved, {len(fixes)} need fixes:')
    for f in fixes: print(f"  {f['key']}: {f['note']}")

open(PATH, 'w').write(json.dumps({'approved': sorted(approved)}, indent=0) + '\n')
print(f'{len(approved)} approved in total')
