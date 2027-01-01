import { getPin } from './storage.js';

export function initPinModal({ pinModal, pinInput, pinError, pinCancel, pinSubmit, onSuccess }) {
  function checkPin() {
    if (pinInput.value === getPin()) {
      pinModal.hidden = true;
      onSuccess();
    } else {
      pinError.hidden = false;
    }
  }

  pinCancel.addEventListener('click', () => {
    pinModal.hidden = true;
  });

  pinSubmit.addEventListener('click', checkPin);
  pinInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') checkPin();
  });

  return function openPinModal() {
    pinInput.value = '';
    pinError.hidden = true;
    pinModal.hidden = false;
    pinInput.focus();
  };
}
