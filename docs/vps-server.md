# Сайтът на нает сървър (VPS) с Ubuntu, Docker и Caddy

Файлът за сървъра е `docker-compose.vps.yml`. Той е отделен от `docker-compose.server.yml` (тестовата среда на
Windows): друго име на проекта, други контейнери и други томове. Двете среди не си пречат.

```
интернет → 80/443 caddy → frontend:3000 → (/api, /media) backend:8000 → db:5432
```

Мрежите са три: `edge` (caddy и frontend), `app` (frontend и backend) и `data` (backend и базата). Frontend не вижда
базата, а базата няма връзка с интернет. **Навън е отворен само Caddy.** Docker заобикаля firewall-а `ufw`, затова не
добавяйте друг ред `ports:` без `127.0.0.1:` отпред.

Командите се пишат на сървъра, освен ако не е казано друго. `<IP>` е адресът на сървъра.

## 1. Първо влизане и защита

На **вашия** компютър направете SSH ключ, ако нямате (`ls ~/.ssh/id_ed25519.pub`):

```bash
ssh-keygen -t ed25519
```

Влезте с паролата от имейла и направете свой потребител вместо root:

```bash
ssh root@<IP>
adduser mitko
usermod -aG sudo mitko
exit
```

От вашия компютър качете ключа и проверете, че влиза без паролата на сървъра:

```bash
ssh-copy-id mitko@<IP>
ssh mitko@<IP>
```

**Оставете този прозорец отворен** и чак тогава спрете влизането с парола и като root:

```bash
printf 'PasswordAuthentication no\nKbdInteractiveAuthentication no\nPermitRootLogin no\n' | sudo tee /etc/ssh/sshd_config.d/00-polli.conf
sudo sshd -t && sudo systemctl restart ssh
sudo sshd -T | grep -E '^(passwordauthentication|permitrootlogin)'
```

Последната команда трябва да покаже два пъти `no`. Проверете от **втори** прозорец, че `ssh mitko@<IP>` още работи,
преди да затворите първия.

Firewall и автоматични поправки за сигурност:

```bash
sudo apt update && sudo apt upgrade -y
sudo apt install -y ufw unattended-upgrades git
sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw allow 443
sudo ufw enable
sudo dpkg-reconfigure -plow unattended-upgrades
```

## 2. Docker

По официалното ръководство: https://docs.docker.com/engine/install/ubuntu/ (частта „Install using the apt
repository“). После:

```bash
sudo usermod -aG docker mitko
exit
```

Влезте пак и проверете с `docker compose version`. Потребител в групата `docker` има на практика права на root,
затова в нея е само вашият.

## 3. Проектът и настройките

Репото и образите са частни. Трябва токен от GitHub → Settings → Developer settings → Personal access tokens →
**Tokens (classic)** с отметки `repo` (за кода) и `read:packages` (за образите).

```bash
docker login ghcr.io -u Dimitrandir
git clone https://github.com/Dimitrandir/Polli.git
cd Polli
cp .env.vps.example .env
chmod 600 .env
mkdir -p backups && chmod 700 backups
nano .env
```

И двете команди питат за парола: там се поставя токенът. В `.env` попълнете:

- `SITE_DOMAIN`: адресът, без `https://` (вижте т. 4);
- `DJANGO_SECRET_KEY` и `POSTGRES_PASSWORD`: за всяко пуснете `openssl rand -hex 32` и поставете резултата;
- `BACKUP_UID`: числото от `id -u`.

Без първите три Docker отказва да тръгне и казва кое липсва.

## 4. Адресът

- **За проба, без домейн:** `SITE_DOMAIN=203-0-113-7.sslip.io`, където числата са IP адресът на сървъра с тирета.
  sslip.io е безплатна услуга, която връща същото IP, и така има истински https без промени в DNS.
- **Поддомейн:** в DNS добавете **A запис** `nov` → `<IP>` и `SITE_DOMAIN=nov.sisesthetics.com`. Старият сайт не се засяга.
- **Истинският адрес:** първо направете т. 4.1 за пощата. После A записът на `sisesthetics.com` → `<IP>` (`www` е CNAME
  към него и го следва сам), `SITE_DOMAIN=sisesthetics.com` и `REDIRECT_DOMAIN=www.sisesthetics.com`. От този момент
  посетителите виждат новия сайт.

Добавяйте само A запис, не и AAAA (IPv6): през IPv6 всички посетители биха изглеждали като един и ограниченията
срещу злоупотреба щяха да ги спират заедно. Проверка на DNS: `dig +short <адресът>` трябва да върне `<IP>`.

### 4.1. Пощата на домейна, преди смяната на истинския адрес

Проверено на 25.12.2026: DNS е в SuperHosting и MX записът на домейна е самият `sisesthetics.com`. Ако само смените
A записа, писмата до адресите `…@sisesthetics.com` ще тръгнат към новия сървър, където няма поща, и ще се загубят.
Затова **преди** смяната:

1. Запис `mail.sisesthetics.com` трябва да е **A запис** към стария сървър (`91.215.216.37`), а не CNAME към домейна.
2. MX на `sisesthetics.com` се сменя на `mail.sisesthetics.com`.
3. Изчакайте няколко часа, пратете писмо до пощата на салона и проверете, че идва.
4. Телефоните и компютрите, в които за сървър на пощата е въведено `sisesthetics.com`, се сменят на `mail.sisesthetics.com`.

Старият хостинг остава платен, докато пощата е там. Проверка: `dig +short MX sisesthetics.com`.

За Brevo домейнът вече има SPF запис. Втори SPF не се добавя: ако Brevo поиска SPF, допълва се съществуващият.

## 5. Пускане

DNS трябва вече да сочи към сървъра, иначе Caddy няма да получи сертификат.

```bash
docker compose pull
docker compose up -d
docker compose exec backend python manage.py import_site_content
docker compose exec backend python manage.py createsuperuser
docker compose ps
docker compose logs caddy
```

Django админът не е достъпен от интернет. Отваря се през SSH от **вашия** компютър:

```bash
ssh -L 8000:127.0.0.1:8000 mitko@<IP>
```

и докато прозорецът е отворен: http://localhost:8000/admin/

## 6. Задължителна проверка отвън

От **вашия** компютър, не от сървъра:

```bash
for p in 22 80 443 3000 5432 8000; do nc -zvw3 <IP> $p; done
```

Трябва да са отворени само 22, 80 и 443. Ако 3000, 5432 или 8000 отговаря, спрете с `docker compose down` и
проверете с кой файл е пуснато (`docker compose ls`).

## 7. Архиви

Всяка нощ в 03:00 базата и качените снимки се записват в `backups/`. Ръчно, например преди ъпдейт:

```bash
docker compose exec backup bash /backup.sh now
```

Архив, който стои само на същия сървър, не помага, ако сървърът изчезне. От **вашия** компютър го теглете редовно:

```bash
rsync -av mitko@<IP>:Polli/backups/ ~/polli-backups/
```

Файловете съдържат лични данни на клиенти, затова ги пазете само на защитен компютър. На сървъра архивите се пазят 14 дни
(`BACKUP_KEEP_DAYS` в `.env`), после се трият сами, но само след успешен нов архив. Копията на вашия компютър не се
пипат.

Възстановяване (заменя сегашните данни с тези от архива):

```bash
docker compose stop backend reminders
docker compose exec -T db pg_restore -U sis -d sis --clean --if-exists --exit-on-error < backups/db-ДАТА.dump
docker compose run --rm -T backend tar -C /data/media -xzf - < backups/media-ДАТА.tar.gz
docker compose up -d
```

Опитайте го веднъж, преди да има истински клиенти. Непробван архив не е архив.

## 8. Ежедневна работа

| Какво | Команда |
|---|---|
| Нова версия от GitHub | `bash deploy/update-vps.sh` |
| Връщане на стара версия | в `.env` `IMAGE_TAG=sha-1a2b3c4`, после `docker compose pull` и `docker compose up -d` |
| След промяна в `.env` | `docker compose up -d` |
| Грешки | `docker compose logs -f backend` (или `caddy`, `frontend`, `backup`) |
| Спиране | `docker compose down` (данните остават) |

**Не пускайте** `docker compose down -v`: то изтрива базата, снимките и сертификатите.

## 9. Преди истински клиенти

- `LOGIN_TEST_CODE` е празно и `LOGIN_ANY_CODE=false`. Иначе всеки, който знае кода, влиза в чужд профил.
- `DJANGO_SECRET_KEY` е нов, направен с `openssl rand -hex 32`, а не взет от примерен файл или от тестовата среда.
- Имейлите през Brevo работят (SPF, DKIM и DMARC записите са добавени).
- Адресът е добавен в Google Cloud Console → Credentials → Authorized JavaScript origins, ако се ползва вход с Google.
- Има архив извън сървъра и възстановяването е пробвано.
