#!/usr/bin/python3
"""Inventario local de solo lectura; publica exclusivamente el snapshot filtrado."""
import concurrent.futures
import datetime as dt
import grp
import json
import os
import pathlib
import pwd
import re
import socket
import subprocess
import sys
import tempfile


def now():
    return dt.datetime.now(dt.timezone.utc).isoformat(timespec='milliseconds').replace('+00:00', 'Z')


def command(*args, stdin=None, allowed=(0,), timeout=5):
    result = subprocess.run(args, input=stdin, text=True, capture_output=True,
                            timeout=timeout, env={**os.environ, 'LC_ALL': 'C'})
    if result.returncode not in allowed:
        # Los errores de herramientas no se publican: pueden incluir información sensible.
        raise RuntimeError(f'{pathlib.Path(args[0]).name}: código {result.returncode}')
    return result


def identity():
    users = pwd.getpwall()
    groups = grp.getgrall()
    primary = {group.gr_gid: group.gr_name for group in groups}
    memberships = {user.pw_name: {primary.get(user.pw_gid, str(user.pw_gid))} for user in users}
    for group in groups:
        for name in group.gr_mem:
            if name in memberships:
                memberships[name].add(group.gr_name)
    return users, groups, memberships


def users_table():
    users, _, memberships = identity()
    return [[u.pw_name, u.pw_uid, u.pw_gid, ', '.join(sorted(memberships[u.pw_name]))]
            for u in sorted(users, key=lambda u: (u.pw_uid, u.pw_name))]


def groups_table():
    users, groups, _ = identity()
    return [[g.gr_name, g.gr_gid, ', '.join(sorted(set(g.gr_mem) | {u.pw_name for u in users if u.pw_gid == g.gr_gid})) or 'Sin miembros']
            for g in sorted(groups, key=lambda g: (g.gr_gid, g.gr_name))]


def administrators():
    users, _, memberships = identity()
    account_state = {}
    epoch_day = (dt.datetime.now(dt.timezone.utc).date() - dt.date(1970, 1, 1)).days
    with open('/etc/shadow', encoding='utf-8') as shadow:
        for line in shadow:
            name, password, changed, _, maximum, _, _, expiry, _ = line.rstrip('\n').split(':')
            password_state = ('Bloqueada/no utilizable' if password.startswith(('!', '*')) else
                              'Vacía' if not password else 'Configurada')
            expired = expiry.isdecimal() and int(expiry) <= epoch_day
            password_expired = changed == '0' or (changed.isdecimal() and maximum.isdecimal() and int(changed) + int(maximum) <= epoch_day)
            account_state[name] = [password_state, 'Sí' if expired else 'No', 'Sí' if password_expired else 'No']
    privileged = {'sudo', 'admin', 'wheel', 'root', 'docker', 'lxd', 'disk'}
    rows = []
    for user in users:
        name = user.pw_name
        sudo = command('/usr/bin/sudo', '-n', '-l', '-U', name, allowed=(0, 1), timeout=2)
        if sudo.returncode != 0 and not re.search(r'not allowed to run sudo|may not run sudo', sudo.stdout + sudo.stderr):
            raise RuntimeError('sudo: no se pudo determinar la política efectiva')
        groups = sorted(memberships[name] & privileged)
        if user.pw_uid == 0 or sudo.returncode == 0 or groups:
            rows.append([name, 'Sí' if user.pw_uid == 0 else 'No', 'Sí' if sudo.returncode == 0 else 'No',
                         ', '.join(groups) or 'Ninguno', *account_state.get(name, ['Desconocida'] * 3), user.pw_shell])
    return rows


def firewall():
    rows = [['UFW efectivo', re.split(r'\s+#\s*', line, maxsplit=1)[0]]
            for line in command('/usr/sbin/ufw', 'status', 'verbose').stdout.splitlines() if line.strip()]
    with open('/etc/default/ufw', encoding='utf-8') as config:
        for line in config:
            match = re.fullmatch(r'DEFAULT_(INPUT|OUTPUT)_POLICY=[\'\"]?(ACCEPT|DROP|REJECT)[\'\"]?\s*', line)
            if match:
                rows.append(['Configurada (efectiva solo si UFW está activo)', f'{match[1]}: {match[2]}'])
    return rows


def ssh_settings():
    keys = set('port permitrootlogin passwordauthentication pubkeyauthentication authenticationmethods '
               'kbdinteractiveauthentication usepam allowusers allowgroups denyusers denygroups maxauthtries '
               'maxsessions maxstartups logingracetime clientaliveinterval clientalivecountmax permitemptypasswords '
               'allowtcpforwarding gatewayports x11forwarding'.split())
    profiles = [('Global', [])]
    user, address = os.environ.get('HSL_SSH_ADMIN_USER'), os.environ.get('HSL_SSH_ADMIN_IP')
    if user and address:
        profiles.append((f'Contexto {user} desde {address}', ['-C', f'user={user},host={address},addr={address}']))
    rows = []
    for label, args in profiles:
        output = command('/usr/sbin/sshd', '-T', *args).stdout
        for line in output.splitlines():
            key, _, value = line.partition(' ')
            if key in keys:
                rows.append([label, key, value])
    return rows


def services(role):
    units = ['ssh.service', 'ssh.socket', 'ufw.service', 'auditd.service', 'cron.service', 'ti3062-security-collect.timer']
    units += ['nginx.service', 'hydrosense-lite.service', 'ti3062-security-api.service'] if role == 'web' else ['mysql.service']
    rows = []
    for unit in units:
        state = dict(line.split('=', 1) for line in command('/usr/bin/systemctl', 'show', '-p',
                     'LoadState,ActiveState,SubState', unit).stdout.splitlines() if '=' in line)
        rows.append([unit, state['LoadState'], state['ActiveState'], state['SubState']])
    return rows


def lines(*args):
    return [[line] for line in command(*args).stdout.splitlines() if line.strip()]


def backup():
    point = os.environ.get('HSL_BACKUP_MOUNT', '/respaldos')
    mounted = command('/usr/bin/findmnt', '--noheadings', '--raw', '--mountpoint', point,
                      '-o', 'SOURCE,FSTYPE', allowed=(0, 1)).stdout.strip()
    devices = json.loads(command('/usr/bin/lsblk', '--json', '--paths', '-o', 'NAME,TYPE,FSTYPE').stdout)['blockdevices']
    rows = [['Montaje exacto', point, mounted or 'No montado']]

    def visit(items):
        for item in items:
            children = item.get('children', [])
            if item.get('fstype') == 'crypto_LUKS':
                mappings = [entry['name'] for entry in children if entry['type'] == 'crypt']
                rows.append(['Volumen LUKS', item['name'], ', '.join(mappings) if mappings else 'Detectado, sin mapeo activo'])
                target = mounted.split()[0] if mounted else ''
                if target and any(os.path.realpath(target) == os.path.realpath(mapping) for mapping in mappings):
                    rows.append(['Cifrado del montaje de respaldo', point, 'Fuente montada sobre el mapeo LUKS indicado'])
            visit(children)

    visit(devices)
    if len(rows) == 1:
        rows.append(['Volumen LUKS', 'BD-05', 'No detectado por lsblk'])
    if mounted and not any(row[0] == 'Cifrado del montaje de respaldo' for row in rows):
        rows.append(['Cifrado del montaje de respaldo', point, 'El origen no se vinculó a un mapeo LUKS detectado'])
    return rows


def mysql(sql):
    return command('/usr/bin/mysql', '--no-defaults', '--protocol=SOCKET', '--user=root',
                   f"--socket={os.environ.get('HSL_MYSQL_SOCKET', '/var/run/mysqld/mysqld.sock')}",
                   '--batch', '--skip-column-names', '--raw', stdin=sql, timeout=6).stdout


def mysql_rows(expression, source):
    return json.loads(mysql(f'SELECT COALESCE(JSON_ARRAYAGG(JSON_ARRAY({expression})), JSON_ARRAY()) FROM {source};'))


def mysql_grants():
    accounts = mysql_rows('QUOTE(User), QUOTE(Host)', 'mysql.user')
    # QUOTE() genera literales SQL de cuentas que ya existen. Nada viene de la API.
    fixed_queries = '\n'.join(f'SHOW GRANTS FOR {user}@{host};' for user, host in accounts)
    result = mysql("SET SESSION sql_mode = '';\n" + fixed_queries)
    rows = []
    for line in result.splitlines():
        if not line.startswith(('GRANT ', 'REVOKE ')) or re.search(r'\bIDENTIFIED\b', line, re.IGNORECASE):
            raise RuntimeError('MySQL: salida de privilegios no reconocida o no publicable')
        rows.append([line])
    return rows


def os_checks(role):
    checks = [
        ('users', 'Usuarios del sistema y pertenencia', ['Usuario', 'UID', 'GID primario', 'Grupos'], users_table),
        ('groups', 'Grupos del sistema', ['Grupo', 'GID', 'Miembros (primarios y suplementarios)'], groups_table),
        ('administrators', 'Estado de cuentas administrativas', ['Usuario', 'UID 0', 'Sudo: autorizaciones enumeradas', 'Grupos privilegiados', 'Contraseña local', 'Cuenta expirada', 'Contraseña expirada', 'Shell'], administrators),
        ('firewall', 'UFW: reglas y políticas de entrada y salida', ['Clase', 'Estado / regla'], firewall),
        ('listeners', 'Puertos en escucha y servicios asociados', ['Socket local, protocolo y proceso'], lambda: lines('/usr/bin/ss', '-H', '-lntup')),
        ('ssh', 'Parámetros efectivos SSH', ['Contexto', 'Parámetro', 'Valor'], ssh_settings),
        ('services', 'Estado de servicios relevantes', ['Unidad', 'Carga', 'Activo', 'Subestado'], lambda: services(role)),
        ('audit', 'Reglas activas de auditoría', ['Regla'], lambda: lines('/usr/sbin/auditctl', '-l')),
        ('network', 'Interfaces, direcciones y rutas locales', ['Información'], lambda: lines('/usr/sbin/ip', '-brief', 'address') +
         lines('/usr/sbin/ip', 'route', 'show', 'table', 'main') + lines('/usr/sbin/ip', '-6', 'route', 'show', 'table', 'main')),
    ]
    if role == 'bd':
        checks += [
            ('mysql_accounts', 'MySQL: cuentas existentes', ['Usuario', 'Host autorizado', 'Cuenta bloqueada'],
             lambda: mysql_rows('User, Host, account_locked', 'mysql.user')),
            ('mysql_grants', 'MySQL: permisos, roles y revocaciones', ['Privilegio asignado'], mysql_grants),
            ('mysql_sessions', 'MySQL: conexiones activas (no cuentas)', ['ID', 'Usuario', 'Origen', 'Base de datos', 'Comando'],
             lambda: mysql_rows('ID, USER, HOST, DB, COMMAND', 'information_schema.PROCESSLIST WHERE ID <> CONNECTION_ID()')),
            ('backup', 'LUKS y montaje de respaldos', ['Control', 'Origen', 'Estado'], backup),
        ]
    return checks


def aws_checks():
    region = os.environ.get('HSL_AWS_REGION', 'us-east-1')
    identifiers = [os.environ.get('HSL_WEB_INSTANCE_ID'), os.environ.get('HSL_BD_INSTANCE_ID')]

    def ec2(operation, *args):
        if len(set(identifiers)) != 2 or any(not re.fullmatch(r'i-[0-9a-f]{8,17}', item or '') for item in identifiers):
            raise RuntimeError('AWS: faltan los dos IDs reales de EC2')
        cli = os.environ.get('HSL_AWS_CLI', '/usr/local/bin/aws')
        try:
            response = subprocess.run([cli, 'ec2', operation, '--region', region, '--output', 'json', '--no-cli-pager',
                                       '--cli-connect-timeout', '2', '--cli-read-timeout', '3', *args],
                                      capture_output=True, text=True, timeout=7,
                                      env={**os.environ, 'AWS_MAX_ATTEMPTS': '1', 'LC_ALL': 'C'})
        except FileNotFoundError as exc:
            raise RuntimeError('AWS CLI v2 no está instalado en WEB-05') from exc
        if response.returncode:
            if re.search(r'UnauthorizedOperation|AccessDenied|NoCredential|Unable to locate credentials', response.stderr):
                raise RuntimeError('AWS: IAM/Academy no autorizó la lectura o no hay un rol de instancia disponible')
            raise RuntimeError('AWS: falló la consulta EC2; verifica región, conectividad y rol')
        return json.loads(response.stdout)

    instance_rows, rule_rows = [], []
    try:
        response = ec2('describe-instances', '--instance-ids', *identifiers)
        instances = {item['InstanceId']: item for reservation in response['Reservations'] for item in reservation['Instances']}
        if set(instances) != set(identifiers):
            raise RuntimeError('AWS: la consulta no devolvió ambas instancias')
        group_names = {}
        for name, identifier in zip(('WEB-05', 'BD-05'), identifiers):
            item = instances[identifier]
            groups = sorted({group['GroupId'] for nic in item.get('NetworkInterfaces', []) for group in nic.get('Groups', [])} |
                            {group['GroupId'] for group in item.get('SecurityGroups', [])})
            for group in groups:
                group_names.setdefault(group, []).append(name)
            instance_rows.append([name, identifier, item.get('VpcId'), item.get('SubnetId'), item.get('PrivateIpAddress'),
                                  item.get('PublicIpAddress', 'Sin IPv4 pública'), item.get('Placement', {}).get('AvailabilityZone'), ', '.join(groups)])
    except (RuntimeError, KeyError, ValueError, subprocess.TimeoutExpired) as error:
        message = str(error) if type(error) is RuntimeError else 'AWS: no se pudo completar la consulta de instancias'
        return [('ec2', message, []), ('security_groups', 'AWS: no se pudieron identificar los grupos asociados', [])]

    try:
        if group_names:
            response = ec2('describe-security-group-rules', '--filters', 'Name=group-id,Values=' + ','.join(sorted(group_names)))
            for rule in response['SecurityGroupRules']:
                group = rule['GroupId']
                egress = rule['IsEgress']
                reference = rule.get('ReferencedGroupInfo', {}).get('GroupId')
                peer = next((rule.get(field) for field in ('CidrIpv4', 'CidrIpv6', 'PrefixListId') if rule.get(field)), reference)
                ports = 'Todos' if rule['IpProtocol'] == '-1' else (f"{rule['FromPort']}–{rule['ToPort']}" if 'FromPort' in rule else 'No aplica')
                rule_rows.append([', '.join(group_names[group]), group, rule['SecurityGroupRuleId'], 'Salida' if egress else 'Entrada',
                                  'Todos' if rule['IpProtocol'] == '-1' else rule['IpProtocol'], ports,
                                  group if egress else peer, peer if egress else group])
        return [('ec2', None, instance_rows), ('security_groups', None, rule_rows)]
    except (RuntimeError, KeyError, ValueError, subprocess.TimeoutExpired) as error:
        message = str(error) if type(error) is RuntimeError else 'AWS: no se pudo completar la consulta de Security Groups'
        return [('ec2', None, instance_rows), ('security_groups', message, [])]


def collect(role, previous):
    started = now()
    last = {section['id']: section.get('lastValidAt') for section in previous.get('sections', [])}

    def section(identifier, title, columns, rows, error=None):
        return dict(id=identifier, title=title, columns=columns, rows=rows, error=error,
                    lastValidAt=last.get(identifier) if error else now())

    if role == 'aws':
        labels = {
            'ec2': ('EC2: instancias y red asociada', ['Instancia', 'ID', 'VPC', 'Subred', 'IP privada', 'IP pública', 'Zona', 'Grupos asociados']),
            'security_groups': ('Security Groups: reglas actuales', ['Instancias', 'Grupo', 'Regla', 'Dirección', 'Protocolo', 'Puerto / tipo-código ICMP', 'Origen', 'Destino']),
        }
        sections = [section(identifier, *labels[identifier], rows, error) for identifier, error, rows in aws_checks()]
    else:
        def run(check):
            identifier, title, columns, read = check
            try:
                return section(identifier, title, columns, read())
            except (OSError, RuntimeError, ValueError, KeyError, subprocess.TimeoutExpired) as error:
                message = str(error) if type(error) is RuntimeError else 'No se completó la consulta local; revise el servicio recolector.'
                return section(identifier, title, columns, [], message)

        with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
            sections = list(pool.map(run, os_checks(role)))
    return dict(source={'web': 'WEB-05', 'bd': 'BD-05', 'aws': 'AWS EC2'}[role], host=socket.gethostname(), startedAt=started,
                finishedAt=now(), sections=sections)


def main():
    role, filename = sys.argv[1:]
    if role not in ('web', 'bd', 'aws'):
        raise SystemExit('Rol inválido')
    path = pathlib.Path(filename)
    previous = json.loads(path.read_text(encoding='utf-8')) if path.exists() else {}
    payload = json.dumps(collect(role, previous), ensure_ascii=False, separators=(',', ':')).encode()
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as output:
        temporary = pathlib.Path(output.name)
        try:
            os.fchmod(output.fileno(), 0o640)
            output.write(payload)
            output.flush()
            if role == 'bd':
                # Hexadecimal derivado del JSON propio, sin interpolar SQL de entradas externas.
                mysql(f'UPDATE ti3062_security.snapshot SET payload=CAST(CONVERT(0x{payload.hex()} USING utf8mb4) AS JSON) WHERE id=1;')
            temporary.replace(path)
        finally:
            temporary.unlink(missing_ok=True)


if __name__ == '__main__':
    main()
