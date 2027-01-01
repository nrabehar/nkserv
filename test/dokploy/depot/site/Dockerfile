FROM postgres:16-alpine
RUN apk add --no-cache busybox-extras && mkdir /www && echo depot-repris > /www/index.html
# Comme une application qui lance ses migrations au démarrage : sans base, elle s'arrête.
CMD ["sh", "-c", "psql -h \"$ADRESSE\" -U postgres -c 'create table if not exists t(n int)' || exit 1; exec busybox-extras httpd -f -p 8000 -h /www"]
