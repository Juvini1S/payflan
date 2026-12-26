-- WhatsApp conversational commerce settings per store
ALTER TABLE stores ADD COLUMN whatsapp_number TEXT;
ALTER TABLE stores ADD COLUMN whatsapp_greeting TEXT;
