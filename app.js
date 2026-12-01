'use strict';
const input = document.getElementById('resume-file');
const zone = document.getElementById('drop-zone');
const error = document.getElementById('file-error');
const selection = document.getElementById('selection');
const status = document.getElementById('file-status');
const announcement = document.getElementById('selection-announcement');
const dialog = document.getElementById('result-dialog');
const skipResume = document.getElementById('skip-resume');
let selectedFile = null;
function clearError() {
  error.textContent = '';
  input.removeAttribute('aria-invalid');
  skipResume.hidden = true;
}
function resetFile() {
  selectedFile = null;
  input.value = '';
  status.textContent = '';
  announcement.textContent = '';
  selection.hidden = true;
}
function chooseFile(files) {
  // Cancelling the picker preserves the previous selection.
  if (!files || files.length === 0) return;
  clearError();
  const file = files[0];
  const problem = files.length !== 1 ? 'Please select one resume at a time.'
    : !/\.(pdf|doc|docx)$/i.test(file.name) ? 'Please choose a PDF, DOC or DOCX file.'
    : file.size === 0 ? 'This file is empty. Please choose another file.'
    : file.size > 10 * 1024 * 1024 ? 'The file is too large. The maximum size is 10 MiB.' : '';
  if (problem) {
    resetFile();
    error.textContent = problem;
    input.setAttribute('aria-invalid', 'true');
    skipResume.hidden = false;
    return;
  }
  selectedFile = file;
  status.textContent = `${file.name} · ${file.size < 1024 * 1024 ? Math.max(1, Math.ceil(file.size / 1024)) + ' KiB' : (file.size / 1024 / 1024).toFixed(1) + ' MiB'}`;
  selection.hidden = false;
  announcement.textContent = `Selected ${status.textContent}`;
}
input.addEventListener('change', () => chooseFile(input.files));
let dragDepth = 0;
zone.addEventListener('dragenter', event => { event.preventDefault(); dragDepth++; zone.classList.add('dragging'); });
zone.addEventListener('dragover', event => { event.preventDefault(); if(event.dataTransfer) event.dataTransfer.dropEffect = 'copy'; });
zone.addEventListener('dragleave', event => { event.preventDefault(); if (--dragDepth <= 0) { dragDepth = 0; zone.classList.remove('dragging'); } });
zone.addEventListener('drop', event => {
  event.preventDefault(); dragDepth = 0; zone.classList.remove('dragging');
  const files = event.dataTransfer?.files;
  if (files?.length) {
    chooseFile(files);
    // A previous native selection must not suppress a later change event:
    // picker A -> drop B -> picker A should select A again.
    input.value = '';
  }
});
// Do not navigate away if a file is accidentally dropped outside the drop zone.
document.addEventListener('dragover', event => event.preventDefault());
document.addEventListener('drop', event => event.preventDefault());
document.getElementById('remove-file').addEventListener('click', () => { resetFile(); clearError(); announcement.textContent = 'File removed.'; input.focus(); });
function showResult(title, message) {
  document.getElementById('result-title').textContent = title;
  document.getElementById('result-message').textContent = message;
  dialog.showModal();
}
document.getElementById('upload-form').addEventListener('submit', event => {
  event.preventDefault();
  if (error.textContent) { input.focus(); return; }
  showResult(selectedFile ? 'Resume selected' : 'Step skipped', selectedFile
    ? `${selectedFile.name} is ready. This frontend demo does not send or store your file.`
    : 'You finished without a resume. This is an optional step in the demo.');
});
document.getElementById('last-step').addEventListener('click', () => showResult('Previous step', 'This assessment includes the resume screen only. Your selected file is kept while you return to this screen.'));
skipResume.addEventListener('click', () => {
  resetFile();
  clearError();
  // Return modal focus to a persistent control, not this now-hidden button.
  input.focus();
  showResult('Step skipped', 'You finished without a resume. This is an optional step in the demo.');
});

document.getElementById('close-dialog').addEventListener('click', () => dialog.close());
