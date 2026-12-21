import { describe, expect, test } from 'bun:test';
import { extractFileIdFromUrl, parseFileReference, parseFileUrl } from '../src/index';
import * as urlTools from '../src/url';

describe('extractFileIdFromUrl', () => {
  test.each([
    '/file-read-298.png',
    '/sub-path/file-read-298.png',
    '/index.php?module=file&method=read&fileID=298',
    '/sub-path/?module=file&method=read&fileID=298',
    'images/file-read-298.JPG?size=small#preview',
    './file-read-298.webp',
    '/file-download-298.html',
    'sub-path/file-download-298-left.html?onlybody=yes#preview',
    '/index.php?module=file&method=download&fileID=298',
    '/sub-path/?fileID=00298&amp;mouse=left&amp;f=download&amp;m=file',
    '/sub-path/index.php?fileID=298&amp;t=png&amp;f=read&amp;m=file#preview',
  ])('extracts 298 from %s', url => {
    expect(extractFileIdFromUrl(url)).toBe(298);
  });

  const siteUrl = 'https://example.com/zentao/';
  test.each([
    ['https://EXAMPLE.com:443/zentao/file-read-298.png', 298],
    ['//example.com/zentao/nested/?m=file&f=read&fileID=37', 37],
    ['/file-read-298.png', 298],
    ['https://example.com/zentao/file-download-298.html', 298],
    ['//example.com/zentao/?m=file&f=download&fileID=298', 298],
    ['https://outside.example/zentao/file-download-298.html', undefined],
    ['https://example.com/zentao-old/file-download-298-left.html', undefined],
    ['https://other.example/zentao/file-read-298.png', undefined],
    ['https://example.com:8443/zentao/file-read-298.png', undefined],
    ['http://example.com/zentao/file-read-298.png', undefined],
    ['https://example.com/zentao-old/file-read-298.png', undefined],
    ['https://example.com/zentao/../file-read-298.png', undefined],
  ] as const)('checks the site for %s', (url, expected) => {
    expect(extractFileIdFromUrl(url, siteUrl)).toBe(expected);
  });

  test.each([
    '',
    'https://example.com/zentao/file-read-298.png',
    '//example.com/zentao/file-read-298.png',
    '/file-read-298.png/preview',
    '/photo.png?next=/file-read-298.png',
    '/other.php?module=file&method=read&fileID=298',
    '/?module=bug&method=read&fileID=298',
    '/?m=file&f=delete&fileID=298',
    '/?module=file&f=read&fileID=298',
    '/?module=file&method=read',
    '/index.php?module=story&method=download&fileID=298',
    '/?m=file&method=download&fileID=298',
    '/file-download-298-left.html/preview',
    '/file-download-298-other.html',
  ])('returns undefined for %s', url => {
    expect(extractFileIdFromUrl(url)).toBeUndefined();
  });

  test.each(['0', '-1', '1.5', '1e2', '298x', '9007199254740992'])('rejects invalid ID %s in both routes', id => {
    expect(extractFileIdFromUrl(`/file-read-${id}.png`)).toBeUndefined();
    expect(extractFileIdFromUrl(`/index.php?m=file&f=read&fileID=${id}`)).toBeUndefined();
    expect(extractFileIdFromUrl(`/file-download-${id}-left.html`)).toBeUndefined();
    expect(extractFileIdFromUrl(`/?module=file&method=download&fileID=${id}`)).toBeUndefined();
  });

  test('accepts the largest safe ID and ignores decimal leading zeros', () => {
    expect(extractFileIdFromUrl('/file-read-9007199254740991.png')).toBe(Number.MAX_SAFE_INTEGER);
    expect(extractFileIdFromUrl('/?m=file&f=read&fileID=00298')).toBe(298);
  });

  test('returns undefined for malformed addresses and unsupported schemes', () => {
    expect(extractFileIdFromUrl('https://[', siteUrl)).toBeUndefined();
    expect(extractFileIdFromUrl('https://example.com/zentao/file-read-298.png', 'invalid')).toBeUndefined();
    expect(extractFileIdFromUrl('file:///zentao/file-read-298.png', siteUrl)).toBeUndefined();
  });
});

describe('attachment URL entry', () => {
  test('shares the public helpers and preserves permissive ID extraction', () => {
    expect(urlTools.extractFileIdFromUrl).toBe(extractFileIdFromUrl);
    expect(urlTools.parseFileUrl).toBe(parseFileUrl);
    expect(extractFileIdFromUrl('/file-read-298.pdf')).toBe(298);
    expect(extractFileIdFromUrl('/file-read-298')).toBeUndefined();
    expect(extractFileIdFromUrl('/?m=file&f=download&fileID=298&fileID=42')).toBe(298);
    expect(extractFileIdFromUrl('/file-read-298.png?m=file&f=download&fileID=42')).toBe(298);
    expect(extractFileIdFromUrl('/?m=file&AMP;f=read&AMP;fileID=298')).toBeUndefined();
  });

  const site = 'https://example.com/zentao';
  test.each([
    ['./file-read-00298.JpG?size=small#preview', { fileID: 298, method: 'read', extension: 'jpg' }],
    ['/zentao/index.php/file-read-298', { fileID: 298, method: 'read' }],
    [site + '/index.php/file-read-298.pdf', { fileID: 298, method: 'read', extension: 'pdf' }],
    ['//example.com/zentao/?fileID=298&AMP;f=read&AMP;m=file&t=png', { fileID: 298, method: 'read' }],
    ['/zentao/index.php?module=file&method=read&fileID=298&viewType=webp', { fileID: 298, method: 'read' }],
    ['/file-download-298.html', { fileID: 298, method: 'download' }],
    ['/file-download-298-left.html?onlybody=yes', { fileID: 298, method: 'download' }],
    ['/?module=file&amp;method=download&amp;fileID=298', { fileID: 298, method: 'download' }],
    ['/?m=file&f=download&fileID=298&t=png', { fileID: 298, method: 'download' }],
  ] as const)('identifies the route and path extension of %s', (url, expected) => {
    expect(parseFileUrl(url, site)).toEqual(expected);
  });

  test.each([
    '/?m=file&f=read&fileID=298&fileID=42',
    '/?module=file&method=read&fileID=298&amp;method=download',
    '/?m=file&m=bug&f=read&fileID=298',
    '/?m=file&f=read&module=file&method=download&fileID=298',
    '/file-read-298.png?size=small&amp;method=download',
    '/?module=file&f=read&fileID=298',
    '/?m=file&amp;amp;f=read&amp;fileID=298',
    '/file-read-9007199254740992.png',
    'https://example.com/zentao-old/file-read-298.png',
    'https://other.example/zentao/file-read-298.png',
  ])('rejects ambiguous or invalid routes for reading %s', url => {
    expect(parseFileUrl(url, site)).toBeUndefined();
  });
});

describe('parseFileReference', () => {
  const site = 'https://example.com/pm';
  const path = '/pm/file-ajaxQuery-Zy1hYmM=-doc-7-YWJj-editor.html';
  const query = '/pm/index.php?m=file&f=ajaxQuery&fileID=Zy1hYmM%3D&objectType=doc&objectID=7&extra=editor';

  test('keeps the lightweight entry independent and the old URL result unchanged', () => {
    expect(urlTools.parseFileReference).toBe(parseFileReference);
    expect(parseFileUrl(path, site)).toBeUndefined();
    expect(parseFileUrl('/file-read-42.png', site)).toEqual({ method: 'read', fileID: 42, extension: 'png' });
    for (const source of [42, '0042', 'file:42', 'file: 42']) {
      expect(parseFileReference(source)).toEqual({ type: 'file', fileID: 42 });
    }
    expect(parseFileReference('file-read-42.PNG', site)).toEqual({ type: 'file', method: 'read', fileID: 42, extension: 'png' });
    expect(parseFileReference('./index.php?module=file&amp;method=read&amp;fileID=42', site)).toEqual({ type: 'file', method: 'read', fileID: 42 });
    expect(parseFileReference(site + '/file-download-42-left.html', site + '/api.php/v2/')).toEqual({ type: 'file', method: 'download', fileID: 42 });
  });

  test('reads padded and unpadded document image keys in both route styles', () => {
    for (const src of [path, path.replace('=', '%3D'), path.replace('=', ''), query, query.replaceAll('&', '&amp;'),
      query.replace('m=', 'module=').replace('f=', 'method='), '//example.com' + path + '#g=ignored']) {
      expect(parseFileReference(src, site)).toEqual({ type: 'documentImage', docID: 7, gid: 'abc' });
    }
    const gid = 'image_A-1+/=';
    expect(parseFileReference(query.replace('Zy1hYmM%3D', encodeURIComponent(btoa('g-' + gid))))).toEqual({ type: 'documentImage', docID: 7, gid });
  });

  test('rejects ambiguous routes, invalid IDs, malformed GIDs and paths outside the installation', () => {
    for (const src of [
      0, -2, 2.5, '1e03', 'file:0', 'file:///tmp/file-read-42.png', Number.MAX_SAFE_INTEGER + 1,
      '/file-read-42.png', '../file-download-42.html', '/pm/%2e%2e/file-read-42.png',
      'https://user@example.com' + path, 'https://other.example' + path, 'https://example.com/pm-old/' + path,
      path + '?fileID=7', path + '?objectID=7', path.replace('-7-', '-0-'), path.replace('-7-', '-9007199254740992-'),
      path.replace('Zy1hYmM=', '%%'), path.replace('Zy1hYmM=', 'Zy1hYmN='), path.replace('Zy1hYmM=', btoa('abc')),
      path.replace('Zy1hYmM=', btoa('g-')), path.replace('Zy1hYmM=', btoa('g-invalid gid')),
      query + '&objectID=7', query + '&module=file', query.replace('extra=editor', 'extra='),
      query.replace('objectType=doc', 'objectType=bug'), query.replace('objectID=7', 'objectID=1e3'),
      query.replace('objectID=7', ''), query.replace('m=file', 'module=file'), query.replace('index.php', 'other.php'),
    ]) expect(parseFileReference(src, site)).toBeUndefined();
    expect(parseFileReference('//example.com' + path)).toBeUndefined();
    expect(parseFileReference(path, 'invalid')).toBeUndefined();
  });
});
