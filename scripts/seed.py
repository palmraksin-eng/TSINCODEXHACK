"""Reset the local database and create the deterministic Doo demo family."""

from backend.db import seed_demo

def main() -> None:
    seed_demo(reset=True)
    print("Seeded 8 demo elders and 14 days of history into backend/doo.db")


if __name__ == "__main__":
    main()
