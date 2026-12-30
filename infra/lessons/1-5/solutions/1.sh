# на app
# Чем вторая копия отличается от первой
diff /etc/uborka/1.env /etc/uborka/2.env || true
echo 'FLOORS=3' | sudo tee -a /etc/uborka/2.env
sudo systemctl restart uborka@2
