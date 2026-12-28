// Hides passwords and card numbers in our responses, and spots the hidden ones when they come back.

export const maskPan = (pan) => {
  if (!pan) return '';
  const digits = String(pan).replace(/\D/g, '');
  if (digits.length <= 4) return digits;
  return `**** **** **** ${digits.slice(-4)}`;
};

export const sanitizeUserForResponse = (user, passwordMask = '****') => {
  const sanitizedUser = { ...user, password: passwordMask };

  delete sanitizedUser.credit_card;

  const card = user.creditCard ?? user.credit_card;
  if (card) {
    sanitizedUser.creditCard = { ...card, pan: maskPan(card.pan) };
  }

  return sanitizedUser;
};

// Our responses hide the password and card number behind asterisks. If a client sends one of those
// user objects back to us, these spot the masked values so we don't save them over the real ones.
export const isMaskedPassword = (password) => password === '***' || password === '****'; // The two masks we send
export const isMaskedPan = (pan) => String(pan).includes('*'); // A real card number never has an asterisk

export const lastFour = (pan) => String(pan).slice(-4);

// Swaps any masked values a client sent back for the real ones from the saved user
export const restoreMaskedValues = (oldUser, sent) => {
  const restored = { ...sent };
  if (isMaskedPassword(sent.password)) restored.password = oldUser.password;
  if (isMaskedPan(sent.creditCard?.pan)) restored.creditCard = { ...sent.creditCard, pan: oldUser.creditCard?.pan };
  return restored;
};
