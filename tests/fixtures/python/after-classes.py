class UserService:
    def __init__(self, db, cache):
        self.db = db
        self.cache = cache

    def get_user(self, user_id: int):
        cached = self.cache.get(user_id)
        if cached:
            return cached
        return self.db.find(user_id)

    def find_users(self, query: str):
        return self.db.search(query)
