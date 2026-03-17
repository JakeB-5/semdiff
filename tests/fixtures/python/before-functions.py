def validate_token(token: str) -> bool:
    return len(token) > 0


def process_data(items: list, limit: int = 100) -> list:
    return items[:limit]


def _internal_helper(x: int) -> int:
    return x * 2
