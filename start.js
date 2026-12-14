// First visit: two files and one button.
let songFile = null;

async function takeFiles(files) {
  for (const file of files) {
    if (/^image\/(png|jpeg|webp)$/.test(file.type)) {
      try {
        useImage(await createImageBitmap(file));
        $('coverName').textContent = file.name;
        $('dropCover').classList.add('filled');
      } catch { $('startStatus').textContent = 'That image could not be read.'; }
    } else if (file.type.startsWith('audio/')) {
      $('songName').textContent = 'Reading…';
      songFile = (await Studio.load(file)) ? file : null;
      $('songName').textContent = songFile ? file.name : 'Could not read it. Try MP3 or WAV.';
      $('dropSong').classList.toggle('filled', !!songFile);
      if (songFile && !$('startTitle').value) $('startTitle').value = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
    } else $('startStatus').textContent = 'Use a PNG, JPG or WebP image, or an audio file.';
  }
}

$('startCover').onchange = (e) => takeFiles(e.target.files);
$('startSong').onchange = (e) => takeFiles(e.target.files);
addEventListener('dragover', (e) => e.preventDefault());
addEventListener('drop', (e) => {
  e.preventDefault(); // never let a dropped file replace the app
  if (document.body.classList.contains('welcoming')) takeFiles(e.dataTransfer.files);
});

$('make').onclick = async () => {
  if (!cover && !Studio.hasSong()) return ($('startStatus').textContent = 'Add a cover or a song first, or see the example.');
  $('title').value = $('startTitle').value.trim();
  $('studio').value = $('startStudio').value.trim();
  render();
  UI.go('ready');
  $('readyStatus').textContent = Studio.hasSong() ? (await Studio.magic()).replace('Record reel', 'Download reel') : 'Add a song in Edit details to make the reel.';
};

$('getReel').onclick = () => {
  if (!Studio.hasSong()) return ($('readyStatus').textContent = 'Add a song in Edit details first.');
  document.querySelector('[data-tab=reel]').click();
  $('readyStatus').textContent = 'The reel records as it plays. Keep this tab open.';
  $('record').click();
};
$('showExample').onclick = () => { $('demo').click(); $('readyStatus').textContent = 'This is an example. Press Play on the preview.'; };
$('wordsOnly').onclick = () => { $('title').value = $('startTitle').value.trim(); $('studio').value = $('startStudio').value.trim(); UI.go('idea'); };

// Coming back to a saved draft: show what is already filled in.
$('startTitle').value = $('title').value;
$('startStudio').value = $('studio').value;
if (cover) {
  $('coverName').textContent = 'Your last cover';
  $('dropCover').classList.add('filled');
}
