"""Exact-object R2 backup and conditional replacement; never list or delete."""
import json, os, sys
from pathlib import Path
from urllib.parse import urlparse
import boto3
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.scrypt import Scrypt

mode, path = sys.argv[1:3]
base = Path(path)
base.mkdir(mode=0o700, parents=True, exist_ok=True)
bucket, key = 'celebrations-exit-production', 'editor-trials/server-drafts-v1.json'
endpoint = urlparse(os.environ['R2_ENDPOINT'])
account = os.environ['CLOUDFLARE_ACCOUNT_ID']
if (endpoint.scheme, endpoint.hostname, endpoint.path.rstrip('/')) != ('https', account+'.r2.cloudflarestorage.com',''):
    raise RuntimeError('Unexpected R2 endpoint')
s3 = boto3.client('s3', region_name='auto', endpoint_url=endpoint.geturl(),
    aws_access_key_id=os.environ['CELEBRATIONS_PROD_R2_ACCESS_KEY_ID'],
    aws_secret_access_key=os.environ['CELEBRATIONS_PROD_R2_SECRET_ACCESS_KEY'])
if mode == 'backup':
    response = s3.get_object(Bucket=bucket, Key=key)
    original = response['Body'].read(5_000_001)
    if not original or len(original)>5_000_000:
        raise RuntimeError('Snapshot missing or over maximum size')
    (base/'before.json').write_bytes(original)
    (base/'r2.json').write_text(json.dumps({k: response[k] for k in ('ETag','ContentType','Metadata') if k in response}))
elif mode=='seal':
    archive = json.dumps({n:(base/n).read_text() for n in ('before.json','r2.json','d1-before.json')}).encode()
    phrase = os.environ['CELEBRATIONS_BACKUP_PASSPHRASE'].encode()
    if len(phrase)<32:
        raise RuntimeError('Backup key missing')
    salt, nonce = os.urandom(16), os.urandom(12)
    secret = Scrypt(salt=salt,length=32,n=2**14,r=8,p=1).derive(phrase)
    aes = AESGCM(secret); aad=b'celebrations-enrollment-release-v1'
    encrypted = aes.encrypt(nonce,archive,aad)
    if aes.decrypt(nonce,encrypted,aad)!=archive:
        raise RuntimeError('Encrypted backup did not restore')
    (base/'rollback.enc').write_bytes(salt+nonce+encrypted)
elif mode in ('activate','restore','verify'):
    previous=json.loads((base/'r2.json').read_text())
    actual=s3.get_object(Bucket=bucket,Key=key)
    payload=actual['Body'].read(5_000_001)
    before=(base/'before.json').read_bytes()
    after=(base/'after.json').read_bytes()
    if mode=='verify':
        if payload!=after: raise RuntimeError('R2 readback does not match candidate')
    elif mode=='activate':
        if payload==after: sys.exit(0)  # Lost response can be independently verified.
        if payload!=before or actual['ETag']!=previous['ETag']:
            raise RuntimeError('R2 drift: no change')
        s3.put_object(Bucket=bucket,Key=key,Body=after,IfMatch=actual['ETag'],
          ContentType=previous.get('ContentType','application/json'),Metadata=previous.get('Metadata',{}))
    else:
        if payload==before: sys.exit(0)
        if payload!=after: raise RuntimeError('R2 changed after activation: not overwriting newer edits')
        s3.put_object(Bucket=bucket,Key=key,Body=before,IfMatch=actual['ETag'],
          ContentType=previous.get('ContentType','application/json'),Metadata=previous.get('Metadata',{}))
else:
    raise RuntimeError('Unknown release operation')
