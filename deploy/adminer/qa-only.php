<?php
// Only the read-only QA user may log in here (ADMINER_ALLOWED_USER, default "qa"), so the main
// database user stays out of reach even though this page is public through the tunnel.
final class PolliQaOnly extends Adminer\Plugin {
	function login(
		$login,
		#[\SensitiveParameter]
		$password
	) {
		$allowed = getenv('ADMINER_ALLOWED_USER') ?: 'qa';
		if ($login !== $allowed) {
			return "Тук може да влезе само потребителят „{$allowed}“.";
		}
		return null;
	}
}

return new PolliQaOnly();
