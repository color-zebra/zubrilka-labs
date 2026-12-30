# Журнал разросся на весь диск, и кто-то его уже удалил. Программа об этом не знает и держит файл открытым.
set -e
log=/var/uborka/log/uborka.log
free=$(df --output=avail -B1 /var/uborka | tail -1)
fallocate -o "$(stat -c %s $log)" -l "$free" $log
unlink $log
