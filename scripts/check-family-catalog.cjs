// 使用隔离的微信存储 / 文件桩验证本地词库，不改动模拟器或真机数据。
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
let modal;
let navigation;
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
  showModal: (options) => { modal = options; },
  navigateTo: (options) => { navigation = options.url; },
};
const load = (name) => require(path.join(root, name + '.ts'));
function reloadServices() {
  Object.keys(require.cache).filter((id) => id.startsWith(path.join(root, 'services/')))
    .forEach((id) => delete require.cache[id]);
  return load('services/family-store');
}
function page(name) {
  let definition;
  global.Page = (value) => { definition = value; };
  const filename = path.join(root, 'pages', name, 'index.ts');
  delete require.cache[require.resolve(filename)];
  require(filename);
  return { ...definition, data: structuredClone(definition.data), setData(values) { Object.assign(this.data, values); } };
}
function record(family, id, file, voice = 'voice-a') {
  files.add(file);
  family.saveRecording(id, '家里的叫法', file, 2, voice);
}

let family = reloadServices();
const { WORDS } = load('data/words');
assert.equal(WORDS.length, 117);
assert.deepEqual(['family', 'daily', 'basic'].map((stage) => WORDS.filter((word) => word.stage === stage).length), [45, 60, 12]);
const legacy = '爸爸 妈妈 爷爷 奶奶 外公 外婆 哥哥 姐姐 弟弟 妹妹 儿子 女儿 家人 吃饭 喝水 睡觉 起床 上班 下班 回家 买菜 做饭 洗碗 扫地 看电视 打电话 下雨 天气 米饭 苹果 杯子 手机 衣服 桌子 椅子 医院 学校 老师 学生 医生'.split(' ');
legacy.forEach((term, index) => assert.equal(WORDS.find((word) => word.id === `field-${String(index + 1).padStart(3, '0')}`).term, term));
record(family, 'field-001', '/test/dad.mp3');
assert.equal(family.getRecordedWords()[0].term, '爸爸');
assert.throws(() => family.saveFamilyLibrary('厨房'), /录入模式/);
family.setFamilyMode('record');
const book = family.saveFamilyLibrary(' 厨房里的话 ');
assert.equal(book.title, '厨房里的话');
assert.throws(() => family.saveFamilyLibrary(book.title), /同名/);
assert.throws(() => family.saveFamilyLibrary('  '), /填写/);
assert.throws(() => family.addFamilyWord('missing', '词', '意思'), /选择或新建/);
assert.throws(() => family.addFamilyWord(book.id, '词', '  '), /填写/);
const word = family.addFamilyWord(book.id, ' 阿嬷 ', ' 祖母，爸爸的母亲 ');
assert.equal(word.term, '阿嬷');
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
assert.equal(family.getFamilyOverview().stages.find((item) => item.key === book.id).recorded, 1);
let store = load('services/store');
store.submitAnswer(word.id, false, false, 'family');
assert.equal(store.getWrongWords()[0].term, '阿嬷');
assert.equal(store.getBookDetail().learned, 0);
const appState = storage.get('daily_vocab_demo_v5');
appState.day.date = '2000-01-01';
appState.wordStates[word.id].dueAt = 0;
storage.set('daily_vocab_demo_v5', appState);
family = reloadServices(); store = load('services/store');
assert(!store.ensureDay().day.planIds.includes(word.id), '家庭自建词不混入主词书计划');
family.setFamilyMode('learn');
assert.throws(() => family.removeFamilyWord(word.id), /录入模式/);
const wordPage = page('family-words');
wordPage.onLoad({ libraryId: book.id }); wordPage.onShow();
assert.equal(wordPage.data.words.length, 1);
assert.equal(wordPage.data.isRecorder, false);
family.setFamilyMode('record'); wordPage.refresh();
wordPage.addWord(); wordPage.inputTerm({ detail: { value: '阿公' } });
wordPage.inputMeaning({ detail: { value: '祖父，爸爸的父亲' } }); wordPage.saveWord();
const second = family.getFamilyWords(book.id).find((item) => item.term === '阿公');
assert(second);
assert.equal(wordPage.data.words[0].id, second.id);
wordPage.remove({ currentTarget: { dataset: { id: second.id } } });
modal.success({ confirm: false });
assert(family.findFamilyWord(second.id), '取消不删除');
modal.success({ confirm: true });
assert.equal(family.findFamilyWord(second.id), undefined);
family.removeRecording(word.id);
assert(family.findFamilyWord(word.id), '仅删除录音保留词条');
assert(!files.has('/test/old.mp3') && !files.has('/test/new.mp3') && !files.has('/test/voice-b.mp3'));
record(family, word.id, '/test/remove-word.mp3');
family.removeFamilyWord(word.id);
assert(!files.has('/test/remove-word.mp3'));
assert.equal(store.getWrongWords().length, 0);
const third = family.addFamilyWord(book.id, '灶头', '做饭的炉灶');
record(family, third.id, '/test/remove-library.mp3');
const manager = page('family-library'); manager.onShow();
manager.removeLibrary({ currentTarget: { dataset: { id: book.id } } });
modal.success({ confirm: false });
assert(family.getFamilyLibraries().some((item) => item.id === book.id));
modal.success({ confirm: true });
assert(!family.getFamilyLibraries().some((item) => item.id === book.id));
assert(!family.findFamilyWord(third.id) && !files.has('/test/remove-library.mp3'));
assert.equal(family.getRecordedWords()[0].term, '爸爸', '保留其他词库录音');
family.removeFamilyWord('field-001');
assert.equal(family.findFamilyWord('field-001'), undefined);
assert(WORDS.some((item) => item.id === 'field-001'), '内置主词书保持完整');
const before = family.getFamilyLibraries();
failStorage = true;
assert.throws(() => family.saveFamilyLibrary('不能保存'), /存储空间/);
failStorage = false;
assert.deepEqual(family.getFamilyLibraries(), before);
manager.editLibrary(); modal.success({ confirm: true, content: '出门买菜' });
assert(navigation.includes('/pages/family-words/index?libraryId=local-book-'));
family = reloadServices();
assert(family.getFamilyLibraries().some((item) => item.title === '出门买菜'));
family.resetFamily();
assert.equal(family.getFamilyWords().length, 117);
assert.equal(family.getFamilyLibraries().length, 3);
assert.equal(family.getRecordedWords().length, 0);
console.log('通过：117 词与旧 ID、录入模式校验、词库 / 词条增删改、持久化、双音色录音清理、出题、错词本、主词书隔离及删除取消。');
