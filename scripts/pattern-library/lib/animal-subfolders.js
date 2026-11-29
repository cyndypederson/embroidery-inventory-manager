/**
 * Subfolders under Animals/ — first matching rule wins (specific before broad).
 */
const ANIMAL_SUBFOLDER_RULES = [
  { folder: 'Bunnies', keywords: ['bunny', 'rabbit', 'peter_rabbit', 'easter_bunny'] },
  {
    folder: 'Dogs-and-cats',
    keywords: [
      'cat',
      'kitten',
      'tabby',
      'kitty',
      'kitties',
      'luckycat',
      'blackcat',
      'catgirl',
      'cat_girl',
      'dog',
      'puppy',
      'puppies',
      'hound',
      'dachshund',
      'corgi',
    ],
  },
  { folder: 'Butterflies-and-moths', keywords: ['butterfly', 'moth', 'caterpillar'] },
  {
    folder: 'Farm-animals',
    keywords: [
      'chicken',
      'rooster',
      'hen',
      'chick',
      'duck',
      'goose',
      'turkey',
      'horse',
      'pony',
      'donkey',
      'mule',
      'cow',
      'calf',
      'pig',
      'goat',
      'sheep',
      'lamb',
    ],
  },
  {
    folder: 'Birds',
    keywords: [
      'bird',
      'hummingbird',
      'chickadee',
      'chickedee',
      'cardinal',
      'robin',
      'sparrow',
      'bluebird',
      'flamingo',
      'peacock',
      'swan',
      'dove',
      'eagle',
      'hawk',
      'owl',
      'penguin',
      'parrot',
      'jay_bird',
      'winterbird',
      'winter_bird',
      'songbird',
      'finch',
      'canary',
      'crow',
      'raven',
    ],
  },
  {
    folder: 'Bees-and-insects',
    keywords: [
      'bee',
      'beetle',
      'ladybug',
      'dragonfly',
      'insect',
      'wasp',
      'hornet',
      'firefly',
      'grasshopper',
      'cricket',
      'snail',
      'slug',
    ],
  },
  { folder: 'Foxes-and-wolves', keywords: ['fox', 'wolf', 'coyote'] },
  { folder: 'Deer-and-reindeer', keywords: ['deer', 'reindeer', 'fawn', 'elk', 'moose', 'antler'] },
  { folder: 'Fantasy-creatures', keywords: ['unicorn', 'dragon', 'phoenix', 'griffin', 'pegasus'] },
  { folder: 'Dinosaurs', keywords: ['dinosaur', 'stegosaurus', 'trex', 't_rex', 'triceratops', 'raptor'] },
  {
    folder: 'Woodland',
    keywords: ['mouse', 'rat', 'frog', 'toad', 'hamster'],
  },
  {
    folder: 'Bears-and-woodland',
    keywords: [
      'bear',
      'squirrel',
      'raccoon',
      'hedgehog',
      'otter',
      'beaver',
      'skunk',
      'badger',
      'chipmunk',
      'bat',
    ],
  },
  {
    folder: 'Fish-and-sea-life',
    keywords: ['fish', 'whale', 'dolphin', 'octopus', 'seahorse', 'jellyfish', 'starfish', 'turtle', 'seal'],
  },
  {
    folder: 'Safari',
    keywords: [
      'elephant',
      'lion',
      'tiger',
      'zebra',
      'giraffe',
      'monkey',
      'ape',
      'panda',
      'koala',
      'sloth',
      'llama',
      'alpaca',
      'camel',
      'kangaroo',
      'leopard',
      'cheetah',
      'hippo',
      'rhino',
      'jungle',
      'safari',
    ],
  },
];

function normalizeForMatch(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[_\-.]+/g, ' ');
}

function classifyAnimalSubfolder(text) {
  const hay = normalizeForMatch(text);
  for (const rule of ANIMAL_SUBFOLDER_RULES) {
    for (const kw of rule.keywords) {
      const needle = kw.replace(/_/g, ' ');
      if (hay.includes(needle)) return rule.folder;
    }
  }
  return 'General';
}

module.exports = { ANIMAL_SUBFOLDER_RULES, classifyAnimalSubfolder, normalizeForMatch };
