import configparser
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "tools"))

import upload_webspace


class UploadTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.config = Path(self.directory.name) / "upload.ini"
        self.write_config()

    def write_config(self, **overrides):
        values = {
            "protocol": "sftp",
            "host": "example.invalid",
            "port": "22",
            "username": "spieler",
            "password": 'test%"\\wort',
            "remote_directory": "/skat",
        }
        values.update(overrides)
        config = configparser.ConfigParser(interpolation=None)
        config["upload"] = values
        with self.config.open("w", encoding="utf-8") as file:
            config.write(file)
        self.config.chmod(0o600)

    @patch("upload_webspace.subprocess.run")
    def test_uploads_allowlisted_files_without_credentials_in_arguments(self, run):
        upload_webspace.upload(self.config)
        calls = run.call_args_list
        self.assertEqual(len(calls), len(upload_webspace.FILES))
        self.assertEqual(calls[-2].args[0][-1], "sftp://example.invalid:22/skat/sw.js")
        self.assertEqual(calls[-1].args[0][-1], "sftp://example.invalid:22/skat/version.json")
        for call in calls:
            command = call.args[0]
            self.assertNotIn('test%"\\wort', " ".join(command))
            self.assertEqual(call.kwargs["input"], 'user = "spieler:test%\\"\\\\wort"\n')
            self.assertTrue(call.kwargs["check"])
            self.assertNotIn("--insecure", command)

    @patch("upload_webspace.subprocess.run")
    def test_relative_remote_directory_is_relative_to_login_home(self, run):
        self.write_config(remote_directory="web/skat")
        upload_webspace.upload(self.config)
        self.assertEqual(run.call_args_list[-1].args[0][-1], "sftp://example.invalid:22/~/web/skat/version.json")

    @patch("upload_webspace.subprocess.run")
    def test_rejects_unsafe_directory_before_upload(self, run):
        for remote in ("/", ".", "../skat"):
            with self.subTest(remote=remote):
                self.write_config(remote_directory=remote)
                with self.assertRaises(ValueError):
                    upload_webspace.upload(self.config)
        run.assert_not_called()

    @patch("upload_webspace.subprocess.run")
    def test_rejects_readable_credentials_file_before_upload(self, run):
        self.config.chmod(0o644)
        with self.assertRaises(ValueError):
            upload_webspace.upload(self.config)
        run.assert_not_called()

    @patch("upload_webspace.subprocess.run")
    def test_stops_after_failed_transfer(self, run):
        run.side_effect = subprocess.CalledProcessError(1, ["curl"])
        with self.assertRaises(subprocess.CalledProcessError):
            upload_webspace.upload(self.config)
        run.assert_called_once()


if __name__ == "__main__":
    unittest.main()
