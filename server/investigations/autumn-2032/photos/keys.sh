# Корень, промежуточный центр и два сертификата: у имени фотографий и у временного имени новой машины. Сроки — как в курсе.
set -e
unset LD_PRELOAD
cd /keys && rm -f *
key() { openssl ecparam -name prime256v1 -genkey -noout -out "$1.key"; }
key root
openssl req -x509 -new -key root.key -subj "/O=Example Trust/CN=Example Root" -not_before 20250101000000Z -not_after 20450101000000Z \
  -addext basicConstraints=critical,CA:TRUE -out root.pem
key ca
openssl req -new -key ca.key -subj "/O=Example Trust/CN=Example CA 3" -out ca.csr
printf 'basicConstraints=critical,CA:TRUE,pathlen:0\nkeyUsage=critical,keyCertSign,cRLSign\n' > ca.ext
openssl x509 -req -in ca.csr -CA root.pem -CAkey root.key -not_before 20300101000000Z -not_after 20350101000000Z -extfile ca.ext -out ca.pem
issue() { # имя, с какого числа, до какого
  key "$1"
  openssl req -new -key "$1.key" -subj "/CN=$1" -out "$1.csr"
  printf "subjectAltName=DNS:%s\nbasicConstraints=CA:FALSE\nextendedKeyUsage=serverAuth\n" "$1" > "$1.ext"
  openssl x509 -req -in "$1.csr" -CA ca.pem -CAkey ca.key -not_before "$2" -not_after "$3" -extfile "$1.ext" -out "$1.pem"
  cat "$1.pem" ca.pem > "$1.fullchain.pem"
}
issue kluch-files.example 20320916061200Z 20321031061200Z
issue new.kluch-files.example 20320928083100Z 20321112083100Z
chmod 644 *
