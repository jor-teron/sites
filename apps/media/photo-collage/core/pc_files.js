/**
 * Photo Collage — Drag-drop file ingestion and single/batch loading (core/pc_files.js)
 */
(function (root, factory) {
  var photoMod = (typeof require === 'function' && typeof module === 'object')
    ? require('./pc_photo.js')
    : (root.PhotoCollageCore && root.PhotoCollageCore.photo);
  var api = factory(photoMod);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  root.PhotoCollageCore = root.PhotoCollageCore || {};
  root.PhotoCollageCore.files = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (photoMod) {
  'use strict';

  var IMAGE_EXT_RE = /\.(jpe?g|png|webp|gif|bmp|avif)$/i;

  function isImageFile(file) {
    if (!file) return false;
    var type = typeof file.type === 'string' ? file.type : '';
    var name = typeof file.name === 'string' ? file.name : '';
    return type.startsWith('image/') || IMAGE_EXT_RE.test(name);
  }

  function isDragWithFiles(e) {
    if (!e.dataTransfer || !e.dataTransfer.types) return false;
    for (var i = 0; i < e.dataTransfer.types.length; i++) {
      if (e.dataTransfer.types[i] === 'Files') return true;
    }
    return false;
  }

  function createFileLoader(deps) {
    var state = deps.state;
    var pushHistory = deps.pushHistory;
    var renderSheets = deps.renderSheets;
    var scheduleAutoSave = deps.scheduleAutoSave;

    function appendPhotosToState(newPhotos) {
      if (!newPhotos || !newPhotos.length) return;
      pushHistory(state);
      var pIdx = 0;
      for (var i = 0; i < state.photos.length && pIdx < newPhotos.length; i++) {
        if (!state.photos[i]) {
          state.photos[i] = newPhotos[pIdx++];
        }
      }
      while (pIdx < newPhotos.length) {
        state.photos.push(newPhotos[pIdx++]);
      }

      renderSheets();
      scheduleAutoSave();
    }

    function handleIncomingFiles(fileList) {
      var files = Array.from(fileList || []).filter(isImageFile);

      if (!files.length) return;

      var loadedCount = 0;
      var newItems = [];

      function finishOne() {
        loadedCount++;
        if (loadedCount === files.length) {
          var validItems = newItems.filter(Boolean);
          if (validItems.length) {
            appendPhotosToState(validItems);
          }
        }
      }

      files.forEach(function (file, idx) {
        var reader = new FileReader();
        reader.onload = function (e) {
          var item = photoMod.createPhotoItem(e.target.result, file.name);
          newItems[idx] = item;
          finishOne();
        };
        reader.onerror = finishOne;
        reader.onabort = finishOne;
        reader.readAsDataURL(file);
      });
    }

    function handleSingleSlotFile(file, slotIndex) {
      if (!isImageFile(file)) {
        if (state.activeSlotIndex === slotIndex) state.activeSlotIndex = null;
        return;
      }
      var clearActiveSlot = function () {
        if (state.activeSlotIndex === slotIndex) state.activeSlotIndex = null;
      };
      var reader = new FileReader();
      reader.onload = function (e) {
        pushHistory(state);
        var item = photoMod.createPhotoItem(e.target.result, file.name);
        while (state.photos.length <= slotIndex) {
          state.photos.push(null);
        }
        state.photos[slotIndex] = item;
        clearActiveSlot();
        renderSheets();
        scheduleAutoSave();
      };
      reader.onerror = clearActiveSlot;
      reader.onabort = clearActiveSlot;
      reader.readAsDataURL(file);
    }

    return {
      isImageFile: isImageFile,
      isDragWithFiles: isDragWithFiles,
      appendPhotosToState: appendPhotosToState,
      handleIncomingFiles: handleIncomingFiles,
      handleSingleSlotFile: handleSingleSlotFile
    };
  }

  return {
    isImageFile: isImageFile,
    isDragWithFiles: isDragWithFiles,
    createFileLoader: createFileLoader
  };
});
