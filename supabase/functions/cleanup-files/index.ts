// cleanup-files: every hour, removes photos nobody may use any more (files_to_erase): those of
// deleted accounts, and before-and-after pairs the client declined or withdrew. It asks the
// database again afterwards, so `done: true` means none are left.
import { eraseFiles } from '../_shared/files.ts';
import { scheduled } from '../_shared/scheduler.ts';

scheduled('cleanup-files', (admin) => eraseFiles(admin, 'files_to_erase', { p_limit: 500 }, 10));
