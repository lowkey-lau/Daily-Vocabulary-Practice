// 使用隔离的微信存储 / 文件桩验证模板与家庭词库，不改动模拟器或真机数据。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const root = path.resolve(__dirname, '../miniprogram');
require.extensions['.ts'] = (module, filename) => {
  const result = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  });
  module._compile(result.outputText, filename);
};
const storage = new Map();
const files = new Set();
let failStorage = false;
global.wx = {
  getStorageSync: (key) => structuredClone(storage.get(key)),
  setStorageSync: (key, value) => {
    if (failStorage) throw new Error('存储空间不足');
    storage.set(key, structuredClone(value));
  },
  removeStorageSync: (key) => storage.delete(key),
  env: { USER_DATA_PATH: '/test' },
  getFileSystemManager: () => ({
    accessSync: (file) => { if (!files.has(file)) throw new Error('文件不存在'); },
    unlinkSync: (file) => files.delete(file),
  }),
  setNavigationBarTitle() {}, showToast() {},
};
const load = (name) => require(path.join(root, name + '.ts'));
function reloadServices() {
  Object.keys(require.cache).filter((id) => id.startsWith(path.join(root, 'services/')))
    .forEach((id) => delete require.cache[id]);
  return load('services/family-store');
}
function record(family, id, file, voice = 'voice-a') {
  files.add(file);
  family.saveRecording(id, '家里的叫法', file, 2, voice);
}

let family = reloadServices();
const { WORDS } = load('data/words');
assert.equal(WORDS.length, 117);
assert.deepEqual(
  ['family', 'daily', 'basic'].map((stage) => WORDS.filter((word) => word.stage === stage).length),
  [45, 60, 12]
);
assert.equal(family.getFamilyLibraries().length, 0, '新用户不应自带家庭词库');
assert.equal(family.getFamilyWords().length, 0);
assert.deepEqual(
  family.getFamilyTemplates().map((item) => [item.id, item.wordCount]),
  [['family', 45], ['daily', 60], ['basic', 12]]
);

assert.throws(() => family.saveFamilyLibrary('模板测试'), /录入模式/);
family.setFamilyMode('record');

const templateBook = family.saveFamilyLibrary('家人称呼', undefined, 'family');
const templateWords = family.getFamilyWords(templateBook.id);
assert.equal(templateWords.length, 45);
assert.equal(templateWords[0].term, '爸爸');
assert.equal(templateWords[0].custom, false);
assert.equal(family.getFamilyLibraries().length, 1);

record(family, templateWords[0].id, '/test/dad.mp3');
assert.equal(family.getRecordedWords()[0].term, '爸爸');

const book = family.saveFamilyLibrary(' 厨房里的话 ');
assert.equal(book.title, '厨房里的话');
assert.throws(() => family.saveFamilyLibrary(book.title), /同名/);
assert.throws(() => family.saveFamilyLibrary('  '), /填写/);
assert.throws(() => family.addFamilyWord(book.id, '词', '  '), /填写/);

const word = family.addFamilyWord(book.id, ' 阿嬷 ', ' 祖母，爸爸的母亲 ');
assert.equal(word.term, '阿嬷');
assert.equal(family.getFamilyWords(book.id).length, 1);
assert.throws(() => family.addFamilyWord(book.id, '阿嬷', '祖母'), /已经有/);

family.saveFamilyLibrary('家里的称呼', book.id);
assert.equal(family.getFamilyWords(book.id)[0].stageLabel, '家里的称呼');
record(family, word.id, '/test/old.mp3');
record(family, word.id, '/test/new.mp3');
record(family, word.id, '/test/voice-b.mp3', 'voice-b');

family = reloadServices();
assert.equal(family.getFamilyWords(book.id)[0].id, word.id);
assert.equal(family.getRecordedWords(book.id)[0].voiceCount, 2);
const questions = family.getFamilyPracticeQuestions(5, book.id);
assert.equal(questions.length, 1);
assert.equal(questions[0].wordId, word.id);
assert.equal(questions[0].voiceOptions.length, 2);
assert.equal(questions[0].options.filter((option) => option.correct).length, 1);
assert.equal(
  questions[0].options.find((option) => option.correct).text,
  '家里的叫法',
  '家庭听音题应选词语，而不是释义'
);
assert.equal(family.getFamilyOverview().stages.find((item) => item.key === book.id).recorded, 1);

const store = load('services/store');
store.submitAnswer(word.id, false, false, 'family');
assert.equal(store.getWrongWords()[0].term, '阿嬷');
assert.equal(store.getBookDetail().totalWords, 117);

family.removeRecording(word.id);
assert(family.findFamilyWord(word.id), '仅删除语音保留词条');
assert(!files.has('/test/old.mp3') && !files.has('/test/new.mp3') && !files.has('/test/voice-b.mp3'));

record(family, word.id, '/test/remove-word.mp3');
family.removeFamilyWord(word.id);
assert(!files.has('/test/remove-word.mp3'));
assert.equal(family.findFamilyWord(word.id), undefined);
assert(WORDS.some((item) => item.id === 'field-001'), '主词书保持完整');

const before = family.getFamilyLibraries();
failStorage = true;
assert.throws(() => family.saveFamilyLibrary('不能保存'), /存储空间/);
failStorage = false;
assert.deepEqual(family.getFamilyLibraries(), before);

family.removeFamilyLibrary(book.id);
assert(!family.getFamilyLibraries().some((item) => item.id === book.id));
family.removeFamilyWord(templateWords[0].id);
assert(WORDS.some((item) => item.id === 'field-001'), '模板词条删除不影响主词书');
family.resetFamily();
assert.equal(family.getFamilyLibraries().length, 0);
assert.equal(family.getFamilyWords().length, 0);
assert.equal(family.getRecordedWords().length, 0);

// 旧版目录迁移：已有用户保留原有词库和录音引用。
storage.set('family_word_catalog_v1', {
  version: 1,
  libraries: [
    { id: 'family', title: '家人称呼' },
    { id: 'daily', title: '日常场景' },
    { id: 'basic', title: '基础词汇' },
  ],
  customWords: [],
  removedIds: [],
});
family = reloadServices();
assert.equal(family.getFamilyLibraries().length, 3);
assert.equal(family.getFamilyWords().length, 117);
assert.equal(family.getFamilyWords('family').length, 45);
console.log('通过：模板库与用户词库分离、117 词、录入权限、词库/词条增删、录音清理、听音选词、主词书隔离、旧目录迁移。');
