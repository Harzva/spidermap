"""Folder-only exclusions before scan and only evidence-based interpretation."""
from pathlib import PurePath
import re
PRIVATE_PATTERN=re.compile(r'(?i)(?:^|[-_. ])(?:session[s]?[-_ ]knowledge|(?:chat|conversation|browser|agent|native|claude|codex)[-_ ](?:history|sessions?|profiles?|transcripts?))(?:$|[-_. ])')

def excluded(path):
    return any(PRIVATE_PATTERN.search(part) for part in PurePath(path).parts)

def marker_family(path):
    p=PurePath(path)
    if excluded(p):return ("excluded_conversation_scope",None)
    low=[x.casefold() for x in p.parts]
    family=re.sub(r'[-.][a-z0-9]{5,8}$','',p.name)
    if any(re.search(r'(?:^|[-._ ])(qa|regression|unit|recovery|test|fixture)(?:$|[-._ ]|\d)',x) for x in low):
        return ("possible_test_or_recovery_copy",family)
    if len(low)>1 and re.search(r'(?:^|[-._ ])(native|vault)(?:$|[-._ ])',low[-1]) and re.fullmatch(r'.*[-.][a-z0-9]{5,8}',low[-1]):
        return ("possible_version_family",family)
    if any(x in ('output','outputs','build','dist','evidence') for x in low):
        return ("possible_generated_assets",family)
    return ("unconfirmed_directory_hint",family)
