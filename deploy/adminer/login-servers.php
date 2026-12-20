<?php
// Adminer can only open the site's own database: the "Server" field is a fixed choice, so the
// page cannot be used to reach any other machine.
require_once 'plugins/login-servers.php';

return new AdminerLoginServers([
	'Polli (база на сайта)' => ['server' => 'db', 'driver' => 'pgsql'],
]);
