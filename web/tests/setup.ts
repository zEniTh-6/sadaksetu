import "@testing-library/jest-dom";

// jsdom has no modal dialogs and no object URLs.
if (typeof HTMLDialogElement !== "undefined") {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  URL.createObjectURL = () => "blob:photo";
  URL.revokeObjectURL = () => {};
}
