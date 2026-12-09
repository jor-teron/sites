/* 3D Builder — tb_main.js: boot. TD3 */
import { RELEASE } from './core/tb_io.js';
import { boot as bootTheme } from './ui/tb_theme.js';
import { boot as bootDlg } from './ui/tb_dlg.js';
import { boot as bootUi } from './ui/tb_ui.js';

export { RELEASE };

bootTheme();
bootDlg();
bootUi();
