import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import * as tarNS from 'tar';
import { Readable } from 'node:stream';

import { extractTarball } from '../lib/github.js';

const tar = tarNS.default ?? tarNS;

test('extractTarball strips the top-level folder like GitHub tarballs', async () => {
  const sandbox = await fs.mkdtemp(path.join(os.tmpdir(), 'repolens-test-'));
  try {
    // Build a fake GitHub tarball: repo-abc123/lib/x.js inside,
    // plus a symlink entry (present in some real repos — must not break extraction).
    await fs.mkdir(path.join(sandbox, 'src', 'repo-abc123', 'lib'), { recursive: true });
    await fs.writeFile(path.join(sandbox, 'src', 'repo-abc123', 'lib', 'x.js'), 'hello');
    await fs.writeFile(path.join(sandbox, 'src', 'repo-abc123', 'README.md'), '# hi');
    await fs.symlink('lib/x.js', path.join(sandbox, 'src', 'repo-abc123', 'link.js'));
    const tarball = path.join(sandbox, 'out.tar.gz');
    await tar.c({ gzip: true, file: tarball, cwd: path.join(sandbox, 'src') }, ['repo-abc123']);

    // Extract both from a buffer and from a stream — both paths are used in prod
    const destBuf = path.join(sandbox, 'dest-buffer');
    await fs.mkdir(destBuf);
    await extractTarball(await fs.readFile(tarball), destBuf);
    assert.equal(await fs.readFile(path.join(destBuf, 'lib', 'x.js'), 'utf8'), 'hello');
    assert.equal(await fs.readFile(path.join(destBuf, 'README.md'), 'utf8'), '# hi');
    // The symlink entry must be skipped entirely — never extracted.
    await assert.rejects(fs.lstat(path.join(destBuf, 'link.js')));

    const destStream = path.join(sandbox, 'dest-stream');
    await fs.mkdir(destStream);
    await extractTarball(Readable.from(await fs.readFile(tarball)), destStream);
    assert.equal(await fs.readFile(path.join(destStream, 'lib', 'x.js'), 'utf8'), 'hello');
  } finally {
    await fs.rm(sandbox, { recursive: true, force: true });
  }
});
