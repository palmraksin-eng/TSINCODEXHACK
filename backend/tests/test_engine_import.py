from ser_engine import __version__


def test_engine_is_available_to_the_backend() -> None:
    assert __version__ == "0.1.0"
