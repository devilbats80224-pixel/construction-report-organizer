import './page.mjs';
// Only enable file selection after the existing change listener is installed.
const file=document.getElementById('backup'),status=document.getElementById('status');
status.textContent='尚未選取檔案。';file.disabled=false;
