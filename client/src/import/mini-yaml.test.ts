import { describe, expect, it } from 'vitest';
import { parseYamlDocuments, YamlError } from './mini-yaml';

describe('parseYamlDocuments (subconjunto de compose e manifestos)', () => {
  it('mapas, listas, escalares e comentários', () => {
    const [doc] = parseYamlDocuments(`
# comentário
version: "3.9"
services:
  web:
    image: nginx:1.25 # comentário no fim
    ports:
      - "8080:80"
      - 443:443
    environment:
      - API_URL=http://api:3000
    replicas: 3
    enabled: true
    none: ~
    url: 'it''s #not a comment'
`);
    expect(doc).toEqual({
      version: '3.9',
      services: {
        web: {
          image: 'nginx:1.25',
          ports: ['8080:80', '443:443'],
          environment: ['API_URL=http://api:3000'],
          replicas: 3,
          enabled: true,
          none: null,
          url: "it's #not a comment",
        },
      },
    });
  });

  it('lista compacta sob a chave e lista de mapas', () => {
    const [doc] = parseYamlDocuments(`
containers:
- name: app
  image: app:1
  ports:
  - containerPort: 8080
- name: side
  image: proxy
`);
    expect(doc).toEqual({
      containers: [
        { name: 'app', image: 'app:1', ports: [{ containerPort: 8080 }] },
        { name: 'side', image: 'proxy' },
      ],
    });
  });

  it('coleções em linha, também em várias linhas', () => {
    const [doc] = parseYamlDocuments(`
command: ["npm", "start"]
labels: {app: web, tier: "front"}
depends_on: [db,
  cache]
`);
    expect(doc).toEqual({ command: ['npm', 'start'], labels: { app: 'web', tier: 'front' }, depends_on: ['db', 'cache'] });
  });

  it('blocos | e > com corte de fim', () => {
    const [doc] = parseYamlDocuments(`
a: |
  linha 1
  linha 2
b: >-
  dobra
  isto

  fim
c: x
`);
    expect(doc).toEqual({ a: 'linha 1\nlinha 2\n', b: 'dobra isto\nfim', c: 'x' });
  });

  it('âncoras, aliases e a chave de mesclagem <<', () => {
    const [doc] = parseYamlDocuments(`
x-common: &common
  restart: always
  environment:
    LOG: info
services:
  api:
    <<: *common
    restart: never
    image: api
  worker:
    <<: *common
`);
    const services = (doc as { services: Record<string, Record<string, unknown>> }).services;
    expect(services['api']).toEqual({ restart: 'never', image: 'api', environment: { LOG: 'info' } });
    expect(services['worker']).toEqual({ restart: 'always', environment: { LOG: 'info' } });
  });

  it('vários documentos com --- e documento vazio ignorado', () => {
    const docs = parseYamlDocuments(`---
kind: Deployment
---
# só comentário
---
kind: Service
...
`);
    expect(docs).toEqual([{ kind: 'Deployment' }, { kind: 'Service' }]);
  });

  it('erro com a linha: tab no recuo e alias desconhecido', () => {
    expect(() => parseYamlDocuments('a:\n\tb: 1')).toThrow(YamlError);
    try {
      parseYamlDocuments('a: 1\nb: *nada');
    } catch (e) {
      expect((e as YamlError).line).toBe(2);
    }
    expect(() => parseYamlDocuments('a: [1, 2')).toThrow(YamlError);
  });
});
