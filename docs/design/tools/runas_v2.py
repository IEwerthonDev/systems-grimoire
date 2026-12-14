"""Runas v2 do Systems Grimoire: glifo por componente, desenhado à mão em grade 24.

Gera docs/design/marca/runas-v2/{simples,detalhada}/*.svg, _sprite.svg e runas.json.
Uso: python3 -I docs/design/tools/runas_v2.py
"""
import json
import math
import os
import re

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
OUT = os.path.join(ROOT, 'marca', 'runas-v2')

GOLD = '#c9a45c'
AMETHYST = '#9b6bff'
INK = '#07050b'

# ---------------------------------------------------------------- glifos (grade 24, traço 1,75)
# nodes: (x, y, raio, 'a' ametista | 'g' ouro)

def gear(cx, cy, r_out, r_in, teeth, tooth=0.42):
    pts = []
    step = 2 * math.pi / teeth
    for i in range(teeth):
        a = i * step - math.pi / 2
        half = step * tooth / 2
        for ang, r in ((a - step / 2 + half * .35, r_in), (a - half, r_out), (a + half, r_out), (a + step / 2 - half * .35, r_in)):
            pts.append((cx + r * math.cos(ang), cy + r * math.sin(ang)))
    d = 'M' + ' L'.join(f'{x:.2f} {y:.2f}' for x, y in pts) + 'Z'
    return d


def cube(cx, cy, w, h):
    t = (cx, cy - h)
    r = (cx + w, cy - h / 2)
    c = (cx, cy)
    l = (cx - w, cy - h / 2)
    f = lambda p: f'{p[0]:g} {p[1]:g}'
    return (f'M{f(t)} L{f(r)} L{f(c)} L{f(l)}Z '
            f'M{f(l)} V{cy + h / 2:g} L{cx:g} {cy + h:g} L{cx + w:g} {cy + h / 2:g} V{cy - h / 2:g} '
            f'M{cx:g} {cy:g} V{cy + h:g}')


GLYPHS = {
    'client_web': {
        'd': 'M5 4.5h14a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-11a2 2 0 0 1 2-2Z M3 9h18 M7 13h10 M7 16h6',
        'nodes': [(6, 6.75, 1, 'a')],
    },
    'client_mobile': {
        'd': 'M9 2.5h6a2.5 2.5 0 0 1 2.5 2.5v14a2.5 2.5 0 0 1-2.5 2.5H9A2.5 2.5 0 0 1 6.5 19V5A2.5 2.5 0 0 1 9 2.5Z M10.5 5.25h3',
        'nodes': [(12, 18.25, 1.1, 'a')],
    },
    'dns': {
        'd': 'M12 5v16.5 M8.5 21.5h7 M12 6h6.25l2.25 2.25-2.25 2.25H12 M12 12.5H5.75L3.5 14.75 5.75 17H12',
        'nodes': [(12, 3, 1.25, 'a')],
    },
    'cdn': {
        'd': 'M18.25 12a6.25 6.25 0 1 1-12.5 0 6.25 6.25 0 0 1 12.5 0Z M5.75 12h12.5 M12 5.75c-2.4 2-2.4 10.5 0 12.5 M12 5.75c2.4 2 2.4 10.5 0 12.5 M12 5.75V4.2 M6.6 15.1l-1.35.8 M17.4 15.1l1.35.8',
        'nodes': [(12, 2.7, 1.35, 'a'), (4, 16.6, 1.2, 'g'), (20, 16.6, 1.2, 'g')],
    },
    'load_balancer': {
        'd': 'M12 5.6V9.5 M12 9.5c0 3.2-7.25 2.8-7.25 6.75V20 M12 9.5V20 M12 9.5c0 3.2 7.25 2.8 7.25 6.75V20 M3 18.25l1.75 1.75 1.75-1.75 M10.25 18.25 12 20l1.75-1.75 M17.5 18.25l1.75 1.75 1.75-1.75',
        'nodes': [(12, 3.9, 1.6, 'a')],
    },
    'api_gateway': {
        'd': 'M5 21V10.5a7 7 0 0 1 14 0V21 M3 21h18 M10.25 12.5 8 14.75 10.25 17 M13.75 12.5 16 14.75 13.75 17',
        'nodes': [(12, 7.6, 1.1, 'a')],
    },
    'rate_limiter': {
        'd': 'M3.5 4h17 M4 4l6 7.5V16 M20 4l-6 7.5V16 M10 16h4',
        'nodes': [(8.5, 7, .85, 'g'), (12, 7, .85, 'g'), (15.5, 7, .85, 'g'), (12, 19.6, 1.35, 'a')],
    },
    'reverse_proxy': {
        'd': 'M11 3.5h2a1.75 1.75 0 0 1 1.75 1.75v13.5A1.75 1.75 0 0 1 13 20.5h-2a1.75 1.75 0 0 1-1.75-1.75V5.25A1.75 1.75 0 0 1 11 3.5Z M2.75 8.5h4 M17.25 8.5h3.75 M18.75 6.25 21 8.5l-2.25 2.25 M21.25 15.5h-4 M6.75 15.5H3 M5.25 13.25 3 15.5l2.25 2.25',
        'nodes': [(12, 12, 1.1, 'a')],
    },
    'websocket_gateway': {
        'd': 'M9.5 5h5a7 7 0 0 1 0 14h-5a7 7 0 0 1 0-14Z M7 9.5h10 M15 7.5l2 2-2 2 M17 14.5H7 M9 12.5l-2 2 2 2',
        'nodes': [],
    },
    'app_server': {
        'd': 'M5.5 3.5h13a1.5 1.5 0 0 1 1.5 1.5v4.5a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 9.5V5a1.5 1.5 0 0 1 1.5-1.5Z M5.5 13h13a1.5 1.5 0 0 1 1.5 1.5V19a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 19v-4.5A1.5 1.5 0 0 1 5.5 13Z M12.5 7.25h4 M12.5 16.75h4',
        'nodes': [(7.75, 7.25, 1.05, 'a'), (7.75, 16.75, 1.05, 'g')],
    },
    'microservice': {
        'd': cube(12, 7, 3.9, 4.4) + ' ' + cube(7.1, 15.6, 3.9, 4.4) + ' ' + cube(16.9, 15.6, 3.9, 4.4),
        'nodes': [],
    },
    'serverless': {
        'd': 'M5.5 3.75H8a2 2 0 0 1 1.85 1.25L16.25 20.25h2.5 M12.1 9.6 6.25 20.25',
        'nodes': [(18.25, 5.5, 1.25, 'a')],
    },
    'worker': {
        'd': gear(12, 12, 8.75, 6.6, 8) + ' M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
        'nodes': [(12, 12, 1.1, 'a')],
    },
    'auth_service': {
        'd': 'M11.25 12a4.25 4.25 0 1 1-8.5 0 4.25 4.25 0 0 1 8.5 0Z M11.25 12H21 M18.75 12v3.5 M15.75 12v2.75',
        'nodes': [(7, 12, 1.2, 'a')],
    },
    'waf': {
        'd': 'M3 13h18v7.5H3Z M3 16.75h18 M8 13v3.75 M16 13v3.75 M12 16.75v3.75 M12 2.75c2.1 2.2 3.4 3.8 3.4 5.6a3.4 3.4 0 0 1-6.8 0c0-1.2.55-2.15 1.3-2.85.25 1 .8 1.55 1.45 1.75-.25-1.45.05-3.05.65-4.5Z',
        'nodes': [],
    },
    'cache_redis': {
        'd': 'M7.5 6h9A1.5 1.5 0 0 1 18 7.5v9a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 6 16.5v-9A1.5 1.5 0 0 1 7.5 6Z M9.5 3v3 M14.5 3v3 M9.5 18v3 M14.5 18v3 M3 9.5h3 M3 14.5h3 M18 9.5h3 M18 14.5h3 M12.9 8.5 10.2 12.4h3.6l-2.7 3.9',
        'nodes': [],
    },
    'sql_db': {
        'd': 'M19 5.5c0 1.4-3.1 2.5-7 2.5S5 6.9 5 5.5 8.1 3 12 3s7 1.1 7 2.5Z M5 5.5v13c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5v-13 M5 12c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5',
        'nodes': [(15.6, 17.6, 1.05, 'a')],
    },
    'nosql_db': {
        'd': 'M19 5.5c0 1.4-3.1 2.5-7 2.5S5 6.9 5 5.5 8.1 3 12 3s7 1.1 7 2.5Z M5 5.5v13c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5v-13 M10.25 10.75c-1.1 0-1.5.5-1.5 1.4v1c0 .7-.4 1.1-1.1 1.1.7 0 1.1.4 1.1 1.1v1c0 .9.4 1.4 1.5 1.4 M13.75 10.75c1.1 0 1.5.5 1.5 1.4v1c0 .7.4 1.1 1.1 1.1-.7 0-1.1.4-1.1 1.1v1c0 .9-.4 1.4-1.5 1.4',
        'nodes': [],
    },
    'object_storage': {
        'd': 'M20 6c0 1.4-3.6 2.5-8 2.5S4 7.4 4 6s3.6-2.5 8-2.5S20 4.6 20 6Z M4 6l1.9 12.6c.2 1.4 2.9 2.4 6.1 2.4s5.9-1 6.1-2.4L20 6 M4.75 11c1.1 1 3.9 1.75 7.25 1.75s6.15-.75 7.25-1.75',
        'nodes': [(12, 16.4, 1.2, 'a')],
    },
    'search_engine': {
        'd': 'M16.5 10.5a6 6 0 1 1-12 0 6 6 0 0 1 12 0Z M14.85 14.85 20.5 20.5 M7.6 9.1a3.2 3.2 0 0 1 2.2-2.1',
        'nodes': [(12.6, 12.6, 1, 'a')],
    },
    'message_queue': {
        'd': 'M3 5.5h15.5 M16.25 3.25 18.5 5.5l-2.25 2.25 M4 10h3a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1Z M10.5 10h3a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1h-3a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1Z M17 10h3a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1h-3a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1Z',
        'nodes': [(18.5, 14, 1.1, 'a')],
    },
    'kafka': {
        'd': 'M15 4H4.25A1.25 1.25 0 0 0 3 5.25v7.5A1.25 1.25 0 0 0 4.25 14H15 M7 4v10 M11 4v10 M15 9h6 M18.5 6.5 21 9l-2.5 2.5 M6.25 21.25 9 18l2.75 3.25',
        'nodes': [(9, 9, 1.05, 'a')],
    },
    'pub_sub': {
        'd': 'M8.6 6.6a4.8 4.8 0 0 0 0 6.8 M15.4 6.6a4.8 4.8 0 0 1 0 6.8 M5.8 3.8a8.8 8.8 0 0 0 0 12.4 M18.2 3.8a8.8 8.8 0 0 1 0 12.4 M12 12.5v9 M9 21.5h6',
        'nodes': [(12, 10, 1.6, 'a')],
    },
    'outbox_relay': {
        'd': 'M11 5.5c0 .83-1.8 1.5-4 1.5S3 6.33 3 5.5 4.8 4 7 4s4 .67 4 1.5Z M3 5.5v13c0 .83 1.8 1.5 4 1.5s4-.67 4-1.5v-13 M3 12c0 .83 1.8 1.5 4 1.5s4-.67 4-1.5 M13 12h8 M18.5 9.5 21 12l-2.5 2.5 M13.5 17h2 M17.5 17h2',
        'nodes': [(16, 12, 1.15, 'a')],
    },
    'game_server': {
        'd': 'M5 3.5h14a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2Z M6.5 8h4 M8.5 6v4 M12 12.5v3.5 M3 17.75h18 M5.5 15.75v4 M12 16v3.75 M18.5 15.75v4',
        'nodes': [(15.75, 8, 1.15, 'a')],
    },
    'notification': {
        'd': 'M6 16.5V11a6 6 0 0 1 9-5.2 M18 11v5.5l1.5 2h-15l1.5-2 M10 20.5a2 2 0 0 0 4 0 M12 3.25V5',
        'nodes': [(18.25, 6.25, 1.6, 'a')],
    },
    'monitoring': {
        'd': 'M5 3.5h14a2 2 0 0 1 2 2v9.5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5.5a2 2 0 0 1 2-2Z M12 17v4 M8.5 21h7 M6 10.5h2.5l1.5-3 2.5 6 1.5-3h2',
        'nodes': [(17.6, 10.5, 1.05, 'a')],
    },
    'logging': {
        'd': 'M5.75 3h12.5a1.75 1.75 0 0 1 0 3.5H5.75a1.75 1.75 0 0 1 0-3.5Z M5.75 17.5h12.5a1.75 1.75 0 0 1 0 3.5H5.75a1.75 1.75 0 0 1 0-3.5Z M6.5 6.5v11 M17.5 6.5v11 M9 10h6 M9 13.75h3.75',
        'nodes': [(15.25, 13.75, 1, 'a')],
    },
}

SCHOOLS = {
    'client': {'d': 'M15.5 8a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0Z M5 20.5a7 7 0 0 1 14 0', 'nodes': [(12, 8, 1, 'a')]},
    'edge': {'d': 'M19.5 12a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0Z M4.5 12h15 M12 4.5c-2.8 2.3-2.8 12.7 0 15 M12 4.5c2.8 2.3 2.8 12.7 0 15', 'nodes': [(12, 12, 1.1, 'a')]},
    'traffic': {'d': 'M12 21v-8 M12 13 6 7 M12 13l6-6 M4.25 9.75V4.75h5 M19.75 9.75V4.75h-5', 'nodes': [(12, 13, 1.35, 'a')]},
    'compute': {'d': 'M3.5 6.5h12c0 2.5 2 4 5 4-1.2 1.6-3 2.4-5.25 2.4h-.75v3.6h2.5v3H7v-3h2.5v-3.6H8A4.5 4.5 0 0 1 3.5 8.4Z', 'nodes': [(12, 3, 1.1, 'a')]},
    'data': {'d': 'M7 3.5h10l4 5-9 12-9-12Z M3 8.5h18 M9.5 3.5 8 8.5l4 12 4-12-1.5-5', 'nodes': [(12, 6, 1, 'a')]},
    'messaging': {'d': 'M4.5 6h15A1.5 1.5 0 0 1 21 7.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 16.5v-9A1.5 1.5 0 0 1 4.5 6Z M3.5 7l8.5 6.25L20.5 7', 'nodes': [(12, 13.25, 1.1, 'a')]},
    'observability': {'d': 'M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12Z M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z', 'nodes': [(12, 12, 1.2, 'a')]},
    'security': {'d': 'M12 2.75 19.5 5.5v6c0 4.6-3.2 7.9-7.5 9.75C7.7 19.4 4.5 16.1 4.5 11.5v-6Z M12 13.25v3', 'nodes': [(12, 10.75, 1.5, 'a')]},
}

def cube_16(cx, cy, w, h):
    return (f'M{cx:g} {cy - h:g} L{cx + w:g} {cy - h / 2:g} V{cy + h / 2:g} L{cx:g} {cy + h:g} '
            f'L{cx - w:g} {cy + h / 2:g} V{cy - h / 2:g}Z M{cx - w:g} {cy - h / 2:g} L{cx:g} {cy:g} L{cx + w:g} {cy - h / 2:g}')


# versão de 16 px: menos elementos, usada no lugar da simples em tamanhos <= 16
GLYPHS_16 = {
    'reverse_proxy': {
        'd': 'M11 3h2a1.5 1.5 0 0 1 1.5 1.5v15A1.5 1.5 0 0 1 13 21h-2a1.5 1.5 0 0 1-1.5-1.5v-15A1.5 1.5 0 0 1 11 3Z M14.5 8H21 M18.25 5.25 21 8l-2.75 2.75 M9.5 16H3 M5.75 13.25 3 16l2.75 2.75',
        'nodes': [],
    },
    'microservice': {
        'd': cube_16(12, 7.25, 4.25, 4.5) + ' ' + cube_16(6.75, 16.5, 4.25, 4.5) + ' ' + cube_16(17.25, 16.5, 4.25, 4.5),
        'nodes': [],
    },
    'cdn': {
        'd': 'M19.5 13.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0Z M4.5 13.5h15 M12 6c-2.75 2.3-2.75 12.7 0 15 M12 6c2.75 2.3 2.75 12.7 0 15',
        'nodes': [(12, 2.9, 1.4, 'a')],
    },
    'nosql_db': {
        'd': 'M20 5.5c0 1.4-3.6 2.5-8 2.5S4 6.9 4 5.5 7.6 3 12 3s8 1.1 8 2.5Z M4 5.5v13c0 1.4 3.6 2.5 8 2.5s8-1.1 8-2.5v-13 M10.25 10H9.5c-.9 0-1.5.5-1.5 1.5v1.25L6.75 14 8 15.25v1.25c0 1 .6 1.5 1.5 1.5h.75 M13.75 10h.75c.9 0 1.5.5 1.5 1.5v1.25L17.25 14 16 15.25v1.25c0 1-.6 1.5-1.5 1.5h-.75',
        'nodes': [],
    },
}

# ---------------------------------------------------------------- metadados

META = {
    'client_web': ('client', 'Cliente web', 'Web Client', 'Janela de navegador: barra de abas no topo e linhas de página.',
                   [('Lucide app-window', 'https://lucide.dev/icons/app-window'), ('Tabler browser', 'https://tabler.io/icons/icon/browser')]),
    'client_mobile': ('client', 'Cliente mobile', 'Mobile Client', 'Celular em pé com entalhe e botão.',
                      [('Lucide smartphone', 'https://lucide.dev/icons/smartphone'), ('game-icons smartphone', 'https://game-icons.net/1x1/delapouite/smartphone.html')]),
    'dns': ('edge', 'DNS', 'DNS', 'Placa de direção: um nome aponta pro endereço certo.',
            [('Lucide signpost', 'https://lucide.dev/icons/signpost'), ('game-icons direction-signs', 'https://game-icons.net/1x1/delapouite/direction-signs.html'), ('AWS Route 53 (Architecture Icons)', 'https://aws.amazon.com/architecture/icons/')]),
    'cdn': ('edge', 'CDN', 'CDN', 'Globo com pontos de presença ligados na borda.',
            [('Tabler world-share', 'https://tabler.io/icons/icon/world-share'), ('AWS CloudFront (Architecture Icons)', 'https://aws.amazon.com/architecture/icons/'), ('Lucide globe', 'https://lucide.dev/icons/globe')]),
    'load_balancer': ('traffic', 'Balanceador de carga', 'Load Balancer', 'Um ponto que se divide em três setas iguais.',
                      [('AWS Elastic Load Balancing (Architecture Icons)', 'https://aws.amazon.com/architecture/icons/'), ('Tabler arrows-split', 'https://tabler.io/icons/icon/arrows-split'), ('Lucide split', 'https://lucide.dev/icons/split')]),
    'api_gateway': ('traffic', 'API Gateway', 'API Gateway', 'Portão em arco com </> passando por dentro.',
                    [('AWS API Gateway (Architecture Icons)', 'https://aws.amazon.com/architecture/icons/'), ('Azure API Management (Azure icons)', 'https://learn.microsoft.com/en-us/azure/architecture/icons/'), ('game-icons gate', 'https://game-icons.net/1x1/delapouite/gate.html')]),
    'rate_limiter': ('traffic', 'Limitador de taxa', 'Rate Limiter', 'Funil: muitos pedidos em cima, uma gota por vez embaixo.',
                     [('Lucide funnel', 'https://lucide.dev/icons/funnel'), ('game-icons funnel', 'https://game-icons.net/1x1/delapouite/funnel.html'), ('game-icons sands-of-time', 'https://game-icons.net/1x1/lorc/sands-of-time.html')]),
    'reverse_proxy': ('traffic', 'Proxy reverso', 'Reverse Proxy', 'Pilar no meio do caminho: ida e volta passam por ele.',
                      [('Lucide arrow-left-right', 'https://lucide.dev/icons/arrow-left-right'), ('Azure Application Gateway (Azure icons)', 'https://learn.microsoft.com/en-us/azure/architecture/icons/')]),
    'websocket_gateway': ('traffic', 'Gateway WebSocket', 'WebSocket Gateway', 'Elo de corrente com duas setas opostas dentro: o canal fica aberto e passa recado nos dois sentidos.',
                          [('Lucide arrow-left-right', 'https://lucide.dev/icons/arrow-left-right'), ('Tabler arrows-exchange', 'https://tabler.io/icons/icon/arrows-exchange'), ('Lucide link-2', 'https://lucide.dev/icons/link-2')]),
    'app_server': ('compute', 'Servidor de aplicação', 'App Server', 'Rack de servidor: duas gavetas com luz acesa.',
                   [('Lucide server', 'https://lucide.dev/icons/server'), ('game-icons server-rack', 'https://game-icons.net/1x1/delapouite/server-rack.html'), ('AWS EC2 (Architecture Icons)', 'https://aws.amazon.com/architecture/icons/')]),
    'microservice': ('compute', 'Microsserviço', 'Microservice', 'Três cubos pequenos e independentes.',
                     [('Lucide boxes', 'https://lucide.dev/icons/boxes'), ('game-icons cubes', 'https://game-icons.net/1x1/lorc/cubes.html')]),
    'serverless': ('compute', 'Serverless', 'Serverless', 'Lambda (λ) com uma centelha: código que só acorda quando chamam.',
                   [('AWS Lambda (Architecture Icons)', 'https://aws.amazon.com/architecture/icons/'), ('Lucide lambda', 'https://lucide.dev/icons/lambda'), ('game-icons lambda', 'https://game-icons.net/1x1/delapouite/lambda.html')]),
    'worker': ('compute', 'Worker', 'Worker', 'Engrenagem de oito dentes trabalhando sozinha.',
               [('Lucide cog', 'https://lucide.dev/icons/cog'), ('game-icons cog', 'https://game-icons.net/1x1/lorc/cog.html')]),
    'auth_service': ('security', 'Autenticação', 'Auth Service', 'Chave: argola, haste e dentes.',
                     [('Lucide key-round', 'https://lucide.dev/icons/key-round'), ('game-icons key', 'https://game-icons.net/1x1/lorc/key.html'), ('AWS IAM / Cognito (Architecture Icons)', 'https://aws.amazon.com/architecture/icons/')]),
    'waf': ('security', 'WAF', 'WAF', 'Muro de tijolos com uma chama em cima: firewall.',
            [('Lucide brick-wall-fire', 'https://lucide.dev/icons/brick-wall-fire'), ('AWS WAF (Architecture Icons)', 'https://aws.amazon.com/architecture/icons/'), ('game-icons brick-wall', 'https://game-icons.net/1x1/delapouite/brick-wall.html')]),
    'cache_redis': ('data', 'Cache', 'Cache', 'Chip de memória com um raio: dado à mão, rápido.',
                    [('Lucide memory-stick', 'https://lucide.dev/icons/memory-stick'), ('AWS ElastiCache (Architecture Icons)', 'https://aws.amazon.com/architecture/icons/'), ('game-icons processor', 'https://game-icons.net/1x1/lorc/processor.html')]),
    'sql_db': ('data', 'Banco SQL', 'SQL Database', 'Cilindro com anéis: tabelas em camadas.',
               [('Lucide database', 'https://lucide.dev/icons/database'), ('AWS RDS (Architecture Icons)', 'https://aws.amazon.com/architecture/icons/'), ('game-icons database', 'https://game-icons.net/1x1/delapouite/database.html')]),
    'nosql_db': ('data', 'Banco NoSQL', 'NoSQL Database', 'Cilindro com { } no corpo: documento em vez de tabela.',
                 [('Lucide file-json', 'https://lucide.dev/icons/file-json'), ('Azure Cosmos DB (Azure icons)', 'https://learn.microsoft.com/en-us/azure/architecture/icons/'), ('Tabler database', 'https://tabler.io/icons/icon/database')]),
    'object_storage': ('data', 'Armazenamento de objetos', 'Object Storage', 'Balde com um objeto dentro.',
                       [('AWS S3 bucket (Architecture Icons)', 'https://aws.amazon.com/architecture/icons/'), ('Tabler bucket', 'https://tabler.io/icons/icon/bucket'), ('game-icons empty-wood-bucket', 'https://game-icons.net/1x1/delapouite/empty-wood-bucket.html')]),
    'search_engine': ('data', 'Motor de busca', 'Search Engine', 'Lupa com brilho na lente.',
                      [('Lucide search', 'https://lucide.dev/icons/search'), ('game-icons magnifying-glass', 'https://game-icons.net/1x1/lorc/magnifying-glass.html')]),
    'message_queue': ('messaging', 'Fila de mensagens', 'Message Queue', 'Caixas em fila com a seta de saída por cima.',
                      [('AWS SQS queue (Architecture Icons)', 'https://aws.amazon.com/architecture/icons/'), ('Lucide list-ordered', 'https://lucide.dev/icons/list-ordered')]),
    'kafka': ('messaging', 'Log de eventos', 'Event Log', 'Fita de registros que só cresce pra frente (seta de append na ponta aberta) e o cursor de leitura parado num registro.',
              [('Tabler timeline-event', 'https://tabler.io/icons/icon/timeline-event'), ('AWS Kinesis / MSK (Architecture Icons)', 'https://aws.amazon.com/architecture/icons/')]),
    'pub_sub': ('messaging', 'Pub/Sub', 'Pub/Sub', 'Torre que emite ondas pros dois lados.',
                [('Lucide radio-tower', 'https://lucide.dev/icons/radio-tower'), ('Tabler broadcast', 'https://tabler.io/icons/icon/broadcast'), ('game-icons megaphone', 'https://game-icons.net/1x1/delapouite/megaphone.html')]),
    'outbox_relay': ('messaging', 'Outbox Relay (CDC)', 'Outbox Relay (CDC)', 'Banco com uma seta que sai dele e segue adiante, e o tracejado do log por baixo: quem lê o que o banco gravou e entrega.',
                     []),
    'game_server': ('compute', 'Servidor de jogo', 'Game Server', 'Servidor com o direcional de um controle no painel e, embaixo, a linha do tempo marcada pelos ticks da simulação.',
                    []),
    'notification': ('messaging', 'Notificação', 'Notification', 'Sino com o ponto de aviso aceso.',
                     [('Lucide bell-dot', 'https://lucide.dev/icons/bell-dot'), ('AWS SNS (Architecture Icons)', 'https://aws.amazon.com/architecture/icons/'), ('game-icons ringing-bell', 'https://game-icons.net/1x1/lorc/ringing-bell.html')]),
    'monitoring': ('observability', 'Monitoramento', 'Monitoring', 'Tela com linha de pulso.',
                   [('Lucide monitor-dot', 'https://lucide.dev/icons/monitor-dot'), ('Lucide activity', 'https://lucide.dev/icons/activity'), ('game-icons heart-beats', 'https://game-icons.net/1x1/delapouite/heart-beats.html')]),
    'logging': ('observability', 'Logs', 'Logging', 'Pergaminho enrolado nas pontas, com linhas escritas.',
                [('Lucide scroll-text', 'https://lucide.dev/icons/scroll-text'), ('game-icons scroll-unfurled', 'https://game-icons.net/1x1/lorc/scroll-unfurled.html')]),
}

SCHOOL_META = {
    'client': ('Cliente', 'Client', 'Pessoa: quem usa o sistema. Moldura: círculo.', [('Lucide user', 'https://lucide.dev/icons/user'), ('game-icons person', 'https://game-icons.net/1x1/delapouite/person.html')]),
    'edge': ('Borda', 'Edge', 'Globo: a entrada do mundo. Moldura: hexágono.', [('Lucide globe', 'https://lucide.dev/icons/globe'), ('game-icons world', 'https://game-icons.net/1x1/lorc/world.html')]),
    'traffic': ('Tráfego', 'Traffic', 'Encruzilhada: caminho que se divide. Moldura: losango.', [('game-icons crossroad', 'https://game-icons.net/1x1/delapouite/crossroad.html'), ('Lucide split', 'https://lucide.dev/icons/split')]),
    'compute': ('Computação', 'Compute', 'Bigorna: onde o trabalho é forjado. Moldura: quadrado de cantos recortados.', [('game-icons anvil', 'https://game-icons.net/1x1/lorc/anvil.html')]),
    'data': ('Dados', 'Data', 'Gema lapidada: o que tem valor e fica guardado. Moldura: gema.', [('game-icons gems', 'https://game-icons.net/1x1/lorc/gems.html'), ('Lucide gem', 'https://lucide.dev/icons/gem')]),
    'messaging': ('Mensageria', 'Messaging', 'Envelope: recado que viaja. Moldura: arco.', [('game-icons envelope', 'https://game-icons.net/1x1/lorc/envelope.html'), ('Lucide mail', 'https://lucide.dev/icons/mail')]),
    'observability': ('Observabilidade', 'Observability', 'Olho: quem vê o sistema por dentro. Moldura: olho.', [('Lucide eye', 'https://lucide.dev/icons/eye'), ('game-icons burning-eye', 'https://game-icons.net/1x1/lorc/burning-eye.html')]),
    'security': ('Segurança', 'Security', 'Escudo com fechadura. Moldura: escudo.', [('Lucide shield', 'https://lucide.dev/icons/shield'), ('game-icons checked-shield', 'https://game-icons.net/1x1/lorc/checked-shield.html')]),
}

# ---------------------------------------------------------------- molduras (grade 96)
# path, centro do glifo, escala do glifo, ponto da gema (topo), pontos de filigrana (x, y, ângulo para fora)

FRAMES = {
    'client': {
        'd': 'M48 10a38 38 0 1 1 0 76 38 38 0 0 1 0-76Z',
        'c': (48, 48), 's': 2.25, 'gem': (48, 10),
        'orn': [(21.1, 21.1, -135), (74.9, 21.1, -45), (21.1, 74.9, 135), (74.9, 74.9, 45), (10, 48, 180), (86, 48, 0)],
    },
    'edge': {
        'd': 'M28 13.4h40L88 48 68 82.6H28L8 48Z',
        'c': (48, 48), 's': 2.2, 'gem': (48, 13.4),
        'orn': [(28, 13.4, -120), (68, 13.4, -60), (28, 82.6, 120), (68, 82.6, 60), (8, 48, 180), (88, 48, 0)],
    },
    'traffic': {
        'd': 'M48 6.5 89.5 48 48 89.5 6.5 48Z',
        'c': (48, 48), 's': 2.05, 'gem': (48, 6.5),
        'orn': [(27.25, 27.25, -135), (68.75, 27.25, -45), (27.25, 68.75, 135), (68.75, 68.75, 45), (6.5, 48, 180), (89.5, 48, 0)],
    },
    'compute': {
        'd': 'M22 13h52a7 7 0 0 0 9 9v52a7 7 0 0 0-9 9H22a7 7 0 0 0-9-9V22a7 7 0 0 0 9-9Z',
        'c': (48, 48), 's': 2.25, 'gem': (48, 13),
        'orn': [(15.6, 15.6, -135), (80.4, 15.6, -45), (15.6, 80.4, 135), (80.4, 80.4, 45), (13, 48, 180), (83, 48, 0)],
    },
    'data': {
        'd': 'M31 9h34l20 23-37 57L11 32Z',
        'c': (48, 42), 's': 1.95, 'gem': (48, 9),
        'orn': [(31, 9, -130), (65, 9, -50), (11, 32, 180), (85, 32, 0)],
    },
    'messaging': {
        'd': 'M14 87V44a34 34 0 0 1 68 0v43Z',
        'c': (48, 50), 's': 2.2, 'gem': (48, 10),
        'orn': [(24, 20, -135), (72, 20, -45), (14, 87, 150), (82, 87, 30), (14, 52, 180), (82, 52, 0)],
    },
    'observability': {
        'd': 'M8 48Q48-14 88 48 48 110 8 48Z',
        'c': (48, 48), 's': 2.08, 'gem': (48, 17),
        'orn': [(8, 48, 180), (88, 48, 0), (28, 26, -120), (68, 26, -60), (28, 70, 120), (68, 70, 60)],
    },
    'security': {
        'd': 'M48 7 83 17v26c0 22-14 37-35 46C27 80 13 65 13 43V17Z',
        'c': (48, 45), 's': 2.05, 'gem': (48, 7),
        'orn': [(13, 17, -135), (83, 17, -45), (13, 42, 180), (83, 42, 0)],
    },
}

DEFS = f'''<defs>
<linearGradient id="rv2-gold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ead09a"/><stop offset=".45" stop-color="{GOLD}"/><stop offset="1" stop-color="#8e6c33"/></linearGradient>
<linearGradient id="rv2-goldg" gradientUnits="userSpaceOnUse" x1="0" y1="8" x2="0" y2="88"><stop offset="0" stop-color="#ead09a"/><stop offset=".5" stop-color="{GOLD}"/><stop offset="1" stop-color="#93703a"/></linearGradient>
<radialGradient id="rv2-plate" cx=".5" cy=".42" r=".62"><stop offset="0" stop-color="#22172f"/><stop offset=".7" stop-color="#130d1b"/><stop offset="1" stop-color="#0b0811"/></radialGradient>
<radialGradient id="rv2-aura"><stop offset="0" stop-color="{AMETHYST}" stop-opacity=".22"/><stop offset="1" stop-color="{AMETHYST}" stop-opacity="0"/></radialGradient>
<radialGradient id="rv2-glow"><stop offset="0" stop-color="#c7a8ff" stop-opacity=".95"/><stop offset=".35" stop-color="{AMETHYST}" stop-opacity=".55"/><stop offset="1" stop-color="{AMETHYST}" stop-opacity="0"/></radialGradient>
</defs>'''


def f(v):
    s = f'{v:.2f}'.rstrip('0').rstrip('.')
    return '0' if s in ('-0', '') else s


def ornament(x, y, ang):
    """Lança com duas volutas e uma folha, apontando para fora da moldura."""
    paths = []
    spear = 'M-1 -1.5 L9.5 0 L-1 1.5Z'
    curl = []
    for s in (1, -1):
        curl.append(f'M1.2 {f(-1.1*s)}C3.6 {f(-2*s)} 5.2 {f(-3.6*s)} 5.4 {f(-5.6*s)}C5.6 {f(-7.6*s)} 3.7 {f(-8.4*s)} 2.6 {f(-7.2*s)}C1.8 {f(-6.3*s)} 2.5 {f(-5.1*s)} 3.6 {f(-5.4*s)}')
        curl.append(f'M2.2 {f(-1.6*s)}C1.2 {f(-3.4*s)} -.6 {f(-4.2*s)} -2.6 {f(-4*s)}')
    leaf = []
    for s in (1, -1):
        leaf.append(f'M3 {f(-1.2*s)}C5 {f(-1.6*s)} 7.2 {f(-1.2*s)} 8.6 {f(-2.8*s)}C6.6 {f(-3.4*s)} 4.4 {f(-2.9*s)} 3 {f(-1.2*s)}Z')
    beads = ''.join(f'<circle cx="3.6" cy="{f(-5.4*s)}" r=".85"/>' for s in (1, -1))
    g = f'<g transform="translate({f(x)} {f(y)}) rotate({f(ang)}) scale(1.32)">'
    g += f'<path d="{spear} {" ".join(leaf)}" fill="url(#rv2-gold)" stroke="{INK}" stroke-width=".7" stroke-linejoin="round"/>'
    g += f'<path d="{" ".join(curl)}" fill="none" stroke="{INK}" stroke-width="2.6" stroke-linecap="round"/>'
    g += f'<path d="{" ".join(curl)}" fill="none" stroke="url(#rv2-gold)" stroke-width="1.2" stroke-linecap="round"/>'
    g += f'<g fill="url(#rv2-gold)" stroke="{INK}" stroke-width=".45">{beads}</g>'
    g += '</g>'
    return g


def node_detail(x, y, r, kind):
    if kind == 'a':
        return (f'<circle cx="{f(x)}" cy="{f(y)}" r="{f(r*3.2)}" fill="url(#rv2-glow)"/>'
                f'<circle cx="{f(x)}" cy="{f(y)}" r="{f(r)}" fill="{AMETHYST}" stroke="{INK}" stroke-width=".35"/>'
                f'<circle cx="{f(x)}" cy="{f(y)}" r="{f(r*.5)}" fill="#f4ecff"/>')
    return f'<circle cx="{f(x)}" cy="{f(y)}" r="{f(r)}" fill="url(#rv2-gold)" stroke="{INK}" stroke-width=".35"/>'


def gem(x, y):
    return (f'<circle cx="{f(x)}" cy="{f(y)}" r="9" fill="url(#rv2-glow)" opacity=".85"/>'
            f'<path d="M{f(x)} {f(y-4.6)}l3.2 4.6-3.2 4.6-3.2-4.6Z" fill="{AMETHYST}" stroke="{INK}" stroke-width=".8"/>'
            f'<path d="M{f(x)} {f(y-4.6)}l3.2 4.6-3.2 4.6-3.2-4.6Z" fill="none" stroke="url(#rv2-gold)" stroke-width=".7"/>'
            f'<path d="M{f(x)} {f(y-2.2)}l1.3 2.2-1.3 2.2-1.3-2.2Z" fill="#f4ecff"/>')


def glyph_detail(g, cx, cy, s):
    tx, ty = cx - 12 * s, cy - 12 * s
    sw = 1.12
    out = [f'<g transform="translate({f(tx)} {f(ty)}) scale({f(s)})" fill="none" stroke-linecap="round" stroke-linejoin="round">']
    out.append(f'<path d="{g["d"]}" stroke="{INK}" stroke-width="{f(sw + 1.1)}"/>')
    out.append(f'<path d="{g["d"]}" stroke="url(#rv2-gold)" stroke-width="{f(sw)}"/>')
    out.append(f'<path d="{g["d"]}" stroke="#f7e7bd" stroke-width=".26" opacity=".55"/>')
    for (x, y, r, k) in g['nodes']:
        out.append(node_detail(x, y, r * .95, k))
    out.append('</g>')
    return ''.join(out)


def detailed_body(cat, g):
    fr = FRAMES[cat]
    cx, cy = fr['c']
    s = fr['s']
    inner = f'translate({f(cx)} {f(cy)}) scale(.87) translate({f(-cx)} {f(-cy)})'
    parts = ['<g transform="translate(48 48) scale(.9) translate(-48 -48)">']
    for (x, y, a) in fr['orn']:
        parts.append(ornament(x, y, a))
    parts.append(f'<path d="{fr["d"]}" fill="url(#rv2-plate)" stroke="{INK}" stroke-width="4.2" stroke-linejoin="round"/>')
    parts.append(f'<path d="{fr["d"]}" fill="none" stroke="url(#rv2-goldg)" stroke-width="1.9" stroke-linejoin="round"/>')
    parts.append(f'<path d="{fr["d"]}" fill="none" stroke="url(#rv2-goldg)" stroke-width=".7" stroke-linejoin="round" opacity=".7" transform="{inner}" vector-effect="non-scaling-stroke"/>')
    parts.append(f'<path d="{fr["d"]}" fill="none" stroke="url(#rv2-goldg)" stroke-width="1.7" stroke-linecap="round" pathLength="112" stroke-dasharray="0 4" opacity=".9" transform="{inner}"/>')
    parts.append(f'<circle cx="{f(cx)}" cy="{f(cy)}" r="27" fill="url(#rv2-aura)"/>')
    parts.append(glyph_detail(g, cx, cy, s))
    gx, gy = fr['gem']
    parts.append(gem(gx, gy))
    parts.append('</g>')
    return ''.join(parts)


def svg_detailed(rid, cat, g, title):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96" width="96" height="96"><title>{title}</title>'
            f'{DEFS}{detailed_body(cat, g)}</svg>\n')


def simple_body(g):
    out = [f'<path d="{g["d"]}"/>']
    for (x, y, r, k) in g['nodes']:
        style = ' style="fill:var(--rune-node,currentColor)"' if k == 'a' else ''
        out.append(f'<circle cx="{f(x)}" cy="{f(y)}" r="{f(r)}" fill="currentColor" stroke="none"{style}/>')
    return ''.join(out)


SIMPLE_ATTRS = 'fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"'


def svg_simple(rid, g, title):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" color="{GOLD}" {SIMPLE_ATTRS}>'
            f'<title>{title}</title>{simple_body(g)}</svg>\n')


def main():
    for sub in ('simples', 'detalhada'):
        os.makedirs(os.path.join(OUT, sub), exist_ok=True)
    entries = []
    symbols_s, symbols_d = [], []
    items = [(k, GLYPHS[k], META[k][0], META[k][1], META[k][2], META[k][3], META[k][4], 'componente') for k in META]
    items += [(f'escola-{k}', SCHOOLS[k], k, v[0], v[1], v[2], v[3], 'escola') for k, v in SCHOOL_META.items()]
    for rid, g, cat, pt, en, metaphor, refs, kind in items:
        title = f'{pt} / {en}'
        with open(os.path.join(OUT, 'simples', f'{rid}.svg'), 'w') as fh:
            fh.write(svg_simple(rid, g, title))
        with open(os.path.join(OUT, 'detalhada', f'{rid}.svg'), 'w') as fh:
            fh.write(svg_detailed(rid, cat, g, title))
        symbols_s.append(f'<symbol id="rv2-{rid}" viewBox="0 0 24 24" {SIMPLE_ATTRS}><title>{title}</title>{simple_body(g)}</symbol>')
        files = {'simples': f'simples/{rid}.svg', 'detalhada': f'detalhada/{rid}.svg'}
        if rid in GLYPHS_16:
            g16 = GLYPHS_16[rid]
            with open(os.path.join(OUT, 'simples', f'{rid}-16.svg'), 'w') as fh:
                fh.write(svg_simple(rid, g16, title).replace('width="24" height="24"', 'width="16" height="16"'))
            symbols_s.append(f'<symbol id="rv2-{rid}-16" viewBox="0 0 24 24" {SIMPLE_ATTRS}><title>{title}</title>{simple_body(g16)}</symbol>')
            files['simples_16'] = f'simples/{rid}-16.svg'
        symbols_d.append(f'<symbol id="rv2-{rid}-d" viewBox="0 0 96 96"><title>{title}</title>{detailed_body(cat, g)}</symbol>')
        entries.append({
            'id': rid, 'tipo': kind, 'escola': cat, 'nome': {'pt': pt, 'en': en}, 'metafora': metaphor,
            'referencias': [{'nome': n, 'url': u} for n, u in refs],
            'arquivos': files,
        })
    sprite = ('<svg xmlns="http://www.w3.org/2000/svg" style="display:none">' + DEFS
              + ''.join(symbols_s) + ''.join(symbols_d) + '</svg>\n')
    with open(os.path.join(OUT, '_sprite.svg'), 'w') as fh:
        fh.write(sprite)
    doc = {
        'versao': 2,
        'grade': {'simples': '24 px, traço 1,75, ponta e junta redondas, currentColor; nó ametista por --rune-node',
                  'simples_16': 'quando existir (arquivos.simples_16, símbolo rv2-<id>-16), usar no lugar da simples em tamanhos <= 16 px',
                  'detalhada': '96 px, moldura da escola com filigrana, ouro #c9a45c, nós ametista #9b6bff'},
        'licenca': 'Desenhos originais. As referências foram consultadas só pela metáfora visual; nenhum path de terceiro foi copiado.',
        'runas': entries,
    }
    with open(os.path.join(OUT, 'runas.json'), 'w') as fh:
        json.dump(doc, fh, ensure_ascii=False, indent=2)
        fh.write('\n')
    print(len(entries), 'runas em', OUT)


if __name__ == '__main__':
    main()
