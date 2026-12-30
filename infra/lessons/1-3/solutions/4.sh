# на app
# Кто ещё сюда ходит: адрес гостя и как он назвался. Телефонов здесь уже нет
sudo tail -n 20 /var/log/nginx/gavan.log | awk '{print $1, $NF}' | sort | uniq -c
# на door
# Экран в холле узнал адрес при запуске и с тех пор не спрашивал. Перезапускаем, и он спросит заново
sudo systemctl restart ekran
