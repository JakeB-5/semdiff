export class UserService {
  private db: Database;

  constructor(db: Database) {
    this.db = db;
  }

  async getUser(id: string): Promise<User> {
    return this.db.findById(id);
  }

  async deleteUser(id: string): Promise<void> {
    await this.db.delete(id);
  }
}

interface UserConfig {
  name: string;
  email: string;
}
