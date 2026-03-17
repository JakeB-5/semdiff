export class UserService {
  private db: Database;
  private cache: Cache;

  constructor(db: Database, cache: Cache) {
    this.db = db;
    this.cache = cache;
  }

  async getUser(id: string): Promise<User> {
    const cached = this.cache.get(id);
    if (cached) return cached;
    return this.db.findById(id);
  }

  async findUsers(query: string): Promise<User[]> {
    return this.db.search(query);
  }
}

interface UserConfig {
  name: string;
  email: string;
  role: string;
}
