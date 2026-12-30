#!/bin/bash
# Удостоверяющий центр лаборатории: главный сертификат, которому верят телефоны, и промежуточный, которым подписаны сертификаты сайтов.
set -e
dir=/keys/ca
[ ! -f $dir/ready ] || exit 0
mkdir -p $dir && cd $dir
openssl ecparam -name prime256v1 -genkey -noout -out root.key
openssl req -x509 -new -key root.key -days 3650 -subj '/O=Gavan Lab/CN=Gavan Lab Root' -out root.crt \
  -addext basicConstraints=critical,CA:TRUE -addext keyUsage=critical,keyCertSign,cRLSign 2>/dev/null
openssl ecparam -name prime256v1 -genkey -noout -out inter.key
openssl req -new -key inter.key -subj '/O=Gavan Lab/CN=Gavan Lab R3' -out inter.csr
printf 'basicConstraints=critical,CA:TRUE,pathlen:0\nkeyUsage=critical,keyCertSign,cRLSign\nsubjectKeyIdentifier=hash\nauthorityKeyIdentifier=keyid\n' >inter.ext
openssl x509 -req -in inter.csr -CA root.crt -CAkey root.key -days 1825 -extfile inter.ext -out inter.crt 2>/dev/null
chmod 600 ./*.key
touch ready
