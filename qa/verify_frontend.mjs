/**
 * Frontend state regression tests, using only Node built-ins.
 * Run from any directory: node path/to/frontend/qa/verify_frontend.mjs
 * Rewrites qa/interaction-results.json with results for the current source.
 * Executes the actual app.js; DOM/file picker behavior is modeled, not a browser.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const qa = path.dirname(fileURLToPath(import.meta.url));
const frontend = path.dirname(qa);
const [script, markup] = await Promise.all([
  readFile(path.join(frontend, 'app.js'), 'utf8'),
  readFile(path.join(frontend, 'index.html'), 'utf8'),
]);

class Target {
  listeners = new Map();
  addEventListener(type, handler) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(handler);
  }
  dispatch(type, fields = {}) {
    const event = { type, target: this, defaultPrevented: false,
      preventDefault() { this.defaultPrevented = true; }, ...fields };
    for (const handler of this.listeners.get(type) ?? []) handler(event);
    return event;
  }
}

class Element extends Target {
  constructor(document, tag, attributes) {
    super();
    this.document = document;
    this.tagName = tag.toUpperCase();
    this.attributes = attributes;
    this.id = attributes.get('id');
    this.hidden = attributes.has('hidden');
    this.disabled = attributes.has('disabled');
    this.dataset = {};
    this.textContent = '';
    this._value = attributes.get('value') ?? '';
    this._files = [];
    this.open = false;
    const classes = new Set((attributes.get('class') ?? '').split(/\s+/).filter(Boolean));
    this.classList = { add: value => classes.add(value), remove: value => classes.delete(value), contains: value => classes.has(value) };
  }
  get value() { return this._value; }
  set value(value) {
    this._value = value;
    if (this.attributes.get('type') === 'file' && value === '') this._files = [];
  }
  get files() { return this._files; }
  // Every filename must reach the document as text, never as markup.
  set innerHTML(_value) { throw new Error(`Unsafe/unmodeled innerHTML write to #${this.id}; use textContent for file names`); }
  setAttribute(key, value) { this.attributes.set(key, String(value)); }
  removeAttribute(key) { this.attributes.delete(key); }
  getAttribute(key) { return this.attributes.get(key) ?? null; }
  focus() { this.document.activeElement = this; }
  showModal() { this.open = true; }
  close() { this.open = false; }
}

function harness() {
  const document = new Target();
  document.activeElement = null;
  document.elements = new Map();
  // Reads real IDs/initial attributes. Intentionally not a general HTML parser.
  for (const match of markup.matchAll(/<([a-z][\w-]*)\b([^<>]*)>/gi)) {
    const [, tag, attributeText] = match;
    const attributes = new Map();
    for (const item of attributeText.matchAll(/([\w:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) {
      attributes.set(item[1], item[2] ?? item[3] ?? item[4] ?? '');
    }
    if (!attributes.has('id')) continue;
    assert.ok(!document.elements.has(attributes.get('id')), `Duplicate HTML id: ${attributes.get('id')}`);
    const element = new Element(document, tag, attributes);
    document.elements.set(element.id, element);
  }
  document.getElementById = id => {
    const element = document.elements.get(id);
    assert.ok(element, `Missing required element #${id} in the actual HTML`);
    return element;
  };
  vm.runInNewContext(script, { document }, { filename: 'frontend/app.js', timeout: 1000 });
  const el = id => document.getElementById(id);
  return { document, el,
    pick(file) {
      const input = el('resume-file');
      const previous = input.files[0];
      // Models native same-file selection suppression; not a real FileList test.
      if (input.files.length === 1 && previous.name === file.name && previous.size === file.size && previous.lastModified === file.lastModified) return false;
      input._files = [file]; input._value = `C:\\fakepath\\${file.name}`;
      input.dispatch('change'); return true;
    },
    cancel() { el('resume-file').dispatch('cancel'); },
    drop(files) { return el('drop-zone').dispatch('drop', { dataTransfer: { files } }); },
    submit() { return el('upload-form').dispatch('submit'); },
    click(id) { el(id).focus(); return el(id).dispatch('click'); },
    assertChosen(name) {
      assert.equal(el('selection').hidden, false);
      assert.ok(el('file-status').textContent.startsWith(name + ' · '));
      assert.equal(el('file-error').textContent, '');
      this.submit();
      assert.equal(el('result-dialog').open, true);
      assert.equal(el('result-title').textContent, 'Resume selected');
      assert.ok(el('result-message').textContent.startsWith(name + ' is ready.'));
    },
  };
}

const makeFile = (name, size = 4096) => Object.freeze({ name, size, lastModified: 1, type: 'application/pdf' });
const cases = [];
function test(name, callback) {
  try { callback(); cases.push({ name, status: 'passed' }); }
  catch (error) { cases.push({ name, status: 'failed', error: error.message, stack: error.stack }); }
}

test('native input remains associated with the clickable upload label and persistent status', () => {
  const h = harness();
  assert.equal(h.el('resume-file').tagName, 'INPUT');
  assert.equal(h.el('resume-file').getAttribute('type'), 'file');
  assert.equal(h.el('drop-zone').tagName, 'LABEL');
  assert.equal(h.el('drop-zone').getAttribute('for'), 'resume-file');
  assert.equal(h.el('selection-announcement').hidden, false);
  assert.equal(h.el('selection-announcement').getAttribute('role'), 'status');
});

test('picker accepts a single valid file, displays its name and supplies a live-status message', () => {
  const h = harness(); h.pick(makeFile('resume.pdf')); h.assertChosen('resume.pdf');
  assert.match(h.el('selection-announcement').textContent, /^Selected resume\.pdf/);
});

test('canceling a later picker preserves the current selection and Finish result', () => {
  const h = harness(); h.pick(makeFile('retained.pdf'));
  const before = h.el('file-status').textContent;
  h.cancel();
  assert.equal(h.el('file-status').textContent, before); h.assertChosen('retained.pdf');
});

test('an empty change notification does not discard the already selected file', () => {
  const h = harness(); h.pick(makeFile('retained.pdf'));
  h.el('resume-file')._files = []; h.el('resume-file').dispatch('change');
  h.assertChosen('retained.pdf');
});

test('Remove clears both application/native selection and restores focus to the file input', () => {
  const h = harness(); h.pick(makeFile('remove.pdf')); h.click('remove-file');
  assert.equal(h.el('selection').hidden, true);
  assert.equal(h.el('file-status').textContent, '');
  assert.equal(h.el('resume-file').value, '');
  assert.equal(h.el('resume-file').files.length, 0);
  assert.equal(h.document.activeElement.id, 'resume-file');
  assert.equal(h.el('selection-announcement').textContent, 'File removed.');
  h.submit(); assert.equal(h.el('result-title').textContent, 'Step skipped');
});

test('the same file can be chosen again after removal', () => {
  const h = harness(); const same = makeFile('same.pdf');
  assert.equal(h.pick(same), true); h.click('remove-file');
  assert.equal(h.pick(same), true); h.assertChosen('same.pdf');
});

test('picker A -> drop B -> picker A clears stale native state and selects A', () => {
  const h = harness(); const a = makeFile('A.pdf');
  h.pick(a); h.drop([makeFile('B.pdf')]);
  assert.ok(h.el('file-status').textContent.startsWith('B.pdf'));
  assert.equal(h.el('resume-file').files.length, 0);
  assert.equal(h.pick(a), true); h.assertChosen('A.pdf');
});

test('Finish without a file prevents form navigation and reports the optional skip', () => {
  const h = harness(); const event = h.submit();
  assert.equal(event.defaultPrevented, true);
  assert.equal(h.el('result-dialog').open, true);
  assert.equal(h.el('result-title').textContent, 'Step skipped');
});

test('a valid dropped file is the file presented by Finish', () => {
  const h = harness(); const event = h.drop([makeFile('drop.docx')]);
  assert.equal(event.defaultPrevented, true); h.assertChosen('drop.docx');
});

test('an invalid selection blocks Finish, clears the previous file and focuses the input', () => {
  const h = harness(); h.pick(makeFile('old.pdf')); h.drop([makeFile('bad.txt')]);
  assert.equal(h.el('selection').hidden, true);
  assert.ok(h.el('file-error').textContent);
  assert.equal(h.el('resume-file').getAttribute('aria-invalid'), 'true');
  assert.equal(h.el('skip-resume').hidden, false);
  h.submit();
  assert.equal(h.el('result-dialog').open, false);
  assert.equal(h.document.activeElement.id, 'resume-file');
});

test('explicit Skip clears invalid state and a subsequent valid choice works', () => {
  const h = harness(); h.drop([makeFile('bad.txt')]); h.click('skip-resume');
  assert.equal(h.el('result-title').textContent, 'Step skipped');
  assert.equal(h.el('file-error').textContent, '');
  assert.equal(h.el('resume-file').getAttribute('aria-invalid'), null);
  assert.equal(h.el('skip-resume').hidden, true);
  assert.equal(h.document.activeElement.id, 'resume-file'); // Script sets this before native modal focus handling.
  h.click('close-dialog'); h.pick(makeFile('new.doc')); h.assertChosen('new.doc');
});

test('choosing a valid file directly after an invalid file clears the error', () => {
  const h = harness(); h.pick(makeFile('invalid.exe')); h.pick(makeFile('fixed.PDF'));
  h.assertChosen('fixed.PDF');
  assert.equal(h.el('skip-resume').hidden, true);
  assert.equal(h.el('resume-file').getAttribute('aria-invalid'), null);
});

test('Last step and closing its explanation preserve the selected file', () => {
  const h = harness(); h.pick(makeFile('preserved.pdf')); h.click('last-step');
  assert.equal(h.el('result-dialog').open, true);
  assert.equal(h.el('result-title').textContent, 'Previous step');
  h.click('close-dialog'); assert.equal(h.el('result-dialog').open, false);
  h.assertChosen('preserved.pdf');
});

test('long and HTML-like file names stay complete literal text in status and result', () => {
  const h = harness();
  const name = 'Resume_' + 'very_long_name_'.repeat(15) + '<img onerror=alert(1)>.pdf';
  h.drop([makeFile(name)]); h.assertChosen(name);
  assert.equal(h.el('file-status').textContent, name + ' · 4 KiB');
  assert.ok(h.el('selection-announcement').textContent.includes(name));
  // innerHTML assignments throw in every Element stub; no markup insertion occurred.
});

for (const [description, files, expected] of [
  ['empty file', [makeFile('empty.pdf', 0)], /empty/i],
  ['one byte beyond the 10 MiB limit', [makeFile('large.pdf', 10 * 1024 * 1024 + 1)], /too large/i],
  ['multiple files', [makeFile('first.pdf'), makeFile('second.pdf')], /one resume/i],
  ['unsupported extension', [makeFile('wrong.png')], /PDF, DOC or DOCX/],
]) {
  test(`validation rejects ${description} without opening a result dialog`, () => {
    const h = harness(); h.drop(files);
    assert.match(h.el('file-error').textContent, expected);
    assert.equal(h.el('selection').hidden, true);
    h.submit(); assert.equal(h.el('result-dialog').open, false);
  });
}

test('exact 10 MiB and each supported extension are accepted', () => {
  for (const name of ['a.pdf', 'b.DOC', 'c.docx']) {
    const h = harness(); h.pick(makeFile(name, 10 * 1024 * 1024)); h.assertChosen(name);
  }
});

test('nested dragenter/dragleave maintains highlighting until the outer boundary is left', () => {
  const h = harness(), zone = h.el('drop-zone');
  zone.dispatch('dragenter'); zone.dispatch('dragenter');
  assert.equal(zone.classList.contains('dragging'), true);
  zone.dispatch('dragleave'); assert.equal(zone.classList.contains('dragging'), true);
  zone.dispatch('dragleave'); assert.equal(zone.classList.contains('dragging'), false);
  // An extra leave must not make the next single enter/leave pair inconsistent.
  zone.dispatch('dragleave'); zone.dispatch('dragenter');
  assert.equal(zone.classList.contains('dragging'), true);
  zone.dispatch('dragleave'); assert.equal(zone.classList.contains('dragging'), false);
});

test('drop resets drag depth; dragover requests copy and cancels its default', () => {
  const h = harness(), zone = h.el('drop-zone'), transfer = {};
  const over = zone.dispatch('dragover', { dataTransfer: transfer });
  assert.equal(over.defaultPrevented, true); assert.equal(transfer.dropEffect, 'copy');
  zone.dispatch('dragenter'); zone.dispatch('dragenter'); h.drop([makeFile('dropped.pdf')]);
  assert.equal(zone.classList.contains('dragging'), false);
  zone.dispatch('dragenter'); zone.dispatch('dragleave');
  assert.equal(zone.classList.contains('dragging'), false);
  h.assertChosen('dropped.pdf');
});

test('empty/non-file drop preserves the file and clears drag highlighting', () => {
  const h = harness(); h.pick(makeFile('keep.pdf'));
  h.el('drop-zone').dispatch('dragenter'); h.drop([]);
  assert.equal(h.el('drop-zone').classList.contains('dragging'), false);
  h.assertChosen('keep.pdf');
});

test('page-level drop/dragover cancel navigation defaults without changing the selection', () => {
  const h = harness(); h.pick(makeFile('unchanged.pdf'));
  assert.equal(h.document.dispatch('dragover').defaultPrevented, true);
  assert.equal(h.document.dispatch('drop', { dataTransfer: { files: [makeFile('outside.pdf')] } }).defaultPrevented, true);
  h.assertChosen('unchanged.pdf');
});

const failed = cases.filter(item => item.status === 'failed');
const result = {
  status: failed.length ? 'failed' : 'passed',
  verified_utc: new Date().toISOString(), node: process.version,
  scope: 'Actual frontend/app.js state logic executed in Node vm against minimal DOM and file-picker state stubs; no browser, server or network used.',
  limitations: [
    'Does not verify visual fidelity, small-screen layout, CSS hover/active appearance, actual pointer/keyboard opening of a native file picker, or screen-reader output.',
    'Native picker cancellation/same-file suppression, FileList clearing, event dispatch and modal state are modeled assumptions.',
    'Focus assertions cover explicit app.js focus calls only; native dialog focus trapping/restoration and Escape dismissal require a browser.',
    'Literal file-name checks reject innerHTML writes in the stub; they are not a browser penetration test.',
  ],
  source_sha256: { 'app.js': createHash('sha256').update(script).digest('hex'), 'index.html': createHash('sha256').update(markup).digest('hex') },
  total: cases.length, passed: cases.length - failed.length, failed: failed.length, cases,
};
const destination = path.join(qa, 'interaction-results.json');
await writeFile(destination, JSON.stringify(result, null, 2) + '\n', 'utf8');
console.log(JSON.stringify({ status: result.status, total: result.total, passed: result.passed, failed: result.failed, output: destination }, null, 2));
for (const item of failed) console.error(`${item.name}\n${item.error}`);
if (failed.length) process.exitCode = 1;
