"""The console log tail must span rotation segments, not just the live file.

A rotating handler renames the live file while a process that inherited the old
descriptor (the gateway's stdout/stderr) keeps appending to the renamed inode.
Reading only the base file then shows a handful of lines and hides the stream.
"""

from hermes_cli.logs import _merged_tail, _read_tail, rotation_segments


def _write(path, text):
    path.write_text(text, encoding="utf-8")
    return path


def test_no_rotation_keeps_plain_tail(tmp_path):
    log = _write(
        tmp_path / "gateway.log",
        "2026-12-04 06:40:00,000 INFO a\n2026-12-04 06:43:00,000 INFO b\n",
    )

    assert rotation_segments(log) == [log]
    assert _merged_tail(log, 5) == [
        "2026-12-04 06:40:00,000 INFO a\n",
        "2026-12-04 06:43:00,000 INFO b\n",
    ]


def test_live_file_first_then_rotated_siblings(tmp_path):
    log = _write(tmp_path / "gateway.log", "2026-12-04 06:43:00,000 INFO b\n")
    _write(tmp_path / "gateway.log.1", "2026-11-11 00:00:00,000 INFO old\n")
    _write(tmp_path / "gateway.log.2", "2026-11-01 00:00:00,000 INFO older\n")

    assert rotation_segments(log) == [
        log,
        tmp_path / "gateway.log.1",
        tmp_path / "gateway.log.2",
    ]


def test_tail_includes_stream_still_writing_the_rotated_inode(tmp_path):
    # Reality after the 06:43 rollover: the managed handler writes a few lines
    # into the new gateway.log, while the inherited stdio fd keeps appending to
    # gateway.log.1 -- the errors only exist there.
    log = _write(
        tmp_path / "gateway.log",
        "2026-12-04 05:35:00,000 INFO rescan\n2026-12-04 06:43:00,000 INFO rescan\n",
    )
    _write(
        tmp_path / "gateway.log.1",
        "2026-11-11 09:00:00,000 INFO startup\n"
        "2026-12-04 08:01:32,558 ERROR Lark: app_id or app_secret is invalid\n",
    )

    tail = _merged_tail(log, 3)

    assert tail[-1].endswith("app_id or app_secret is invalid\n")
    assert [line[:19] for line in tail] == [
        "2026-12-04 05:35:00",
        "2026-12-04 06:43:00",
        "2026-12-04 08:01:32",
    ]


def test_unstamped_continuation_lines_follow_their_record(tmp_path):
    log = _write(
        tmp_path / "gateway.log",
        "2026-12-04 06:43:00,000 INFO base\n",
    )
    _write(
        tmp_path / "gateway.log.1",
        "2026-12-04 08:01:32,558 ERROR boom\n"
        "Traceback (most recent call last):\n"
        "  File \"x.py\", line 1\n",
    )

    tail = _merged_tail(log, 4)

    assert tail[-3:] == [
        "2026-12-04 08:01:32,558 ERROR boom\n",
        "Traceback (most recent call last):\n",
        "  File \"x.py\", line 1\n",
    ]


def test_filtered_tail_sees_rotated_segment(tmp_path):
    log = _write(tmp_path / "gateway.log", "2026-12-04 06:43:00,000 INFO quiet\n")
    _write(
        tmp_path / "gateway.log.1",
        "2026-12-04 08:01:32,558 ERROR Lark: invalid\n",
    )

    assert _read_tail(log, 5, has_filters=True, min_level="ERROR") == [
        "2026-12-04 08:01:32,558 ERROR Lark: invalid\n",
    ]
