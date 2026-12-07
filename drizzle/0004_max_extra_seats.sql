-- Optional cap on extra seats/accounts a buyer can add at checkout (NULL = unlimited)
ALTER TABLE products ADD COLUMN max_extra_seats INTEGER;
