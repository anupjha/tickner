// Save a text file through the platform; when saving isn't possible here, show the text so it can be copied.
import { el } from './dom.js';
import { toast, openDialog, closeDialog, dlgBtn, copyText } from './ui.js';
import { saveTextFile } from './platform.js';

export async function exportFile(filename, text, title = 'Export') {
  const result = await saveTextFile(filename, text);
  if (result === 'saved') toast('File saved');
  else if (result === 'error') toast('Couldn’t save the file');
  else if (result === 'unsupported') {
    const ta = el('textarea', { className: 'dlg-text', value: text, readOnly: true });
    ta.onfocus = () => ta.select();
    openDialog(title, `Saving files isn’t available here. Copy this text and keep it in a file named ${filename}.`, [ta],
      [dlgBtn('Copy', 'btn-default', () => copyText(text, () => toast('Copied to clipboard'))), dlgBtn('Close', 'btn-outline', closeDialog)]);
  }
  return result;
}
