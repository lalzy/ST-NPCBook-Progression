// Core ascension milestones (combat-signal and narrative milestones).
export const ASCENSION_XP = '{LEVEL} * 1000 - {xp}';
export const CORE_MILESTONES = [
    {
      signal: 'the-ritual',
      trait: 'The Ritual',
      cutscene: {
        title: 'The Ritual',
        prompt: 'Narrate, as a standalone cutscene of two to four vivid paragraphs, the moment {{name}}\'s ritual completes: the last of the ten lives ends, and {{name}}\'s own flesh is ripped apart in an excruciating, gory unmaking. What is left rises as a lich, undead and terrible, with everything {{name}} knew still in its mind. Write only the scene.',
      },
      changes: { race: 'Lich', ascension: true, level: 10, traits: { add: ['Lichdom', 'Monster'], remove: ['The Ritual'] } },
      grant: { xp: ASCENSION_XP },
      combat: { conditions: ['Lichdom'] },
    },
    {
      signal: 'celestial-calling',
      // Blessed Virgin (hidden) carries the calling; raised up, it is a Celestial (the race brings Divinity: Maiden Song)
      trait: 'Blessed Virgin',
      cutscene: {
        title: 'Divinity',
        prompt: 'Narrate, as a standalone cutscene of two to four vivid paragraphs, the moment {{name}}\'s celestial patron is won over and raises {{name}} up: holy light, a body remade, wings, a voice like a choir. {{name}} becomes a celestial, with everything {{name}} knew still in its mind. Write only the scene.',
      },
      changes: { race: 'Celestial', ascension: true, level: 10, traits: { add: ['Ascended'], remove: ['Blessed Virgin'] } },
      grant: { xp: ASCENSION_XP },
      combat: { conditions: ['Ascension'] },
    },
    {
      signal: 'war-gods-trial',
      trait: "War God's Trial",
      cutscene: {
        title: "War God's Trial",
        prompt: 'Narrate, as a standalone cutscene of two to four vivid paragraphs, the moment {{name}} slays an awesome beast with its own hand, and the war god, having judged {{name}} worthy, claims it: {{name}} becomes the war god incarnate, a god of battle made flesh, with everything {{name}} knew still in its mind. Write only the scene.',
      },
      changes: { race: 'War God Incarnate', ascension: true, level: 10, traits: { add: ['Incarnate'], remove: ["War God's Trial"] } },
      grant: { xp: ASCENSION_XP },
      combat: { conditions: ['War-god incarnation'] },
    },
    {
      signal: 'express-shipping',
      trait: 'Mail order bride!',
      // Mail order bride! stays on the doll (its Initiative 99): delivered once, it is never delivered again
      unless: 'Living Doll',
      cutscene: {
        title: 'Mail order bride!',
        prompt: 'Narrate, as a standalone, absurd and funny cutscene of two to four paragraphs, how {{name}} flees alone, leaving the whole party behind mid-fight, so fast and so free that reality files {{name}} as a parcel: {{name}} is delivered, stamped and gift-wrapped, and unboxes as a living Russian doll, lovely, hollow and weightless on its feet, with everything {{name}} knew still in its mind. Write only the scene.',
      },
      changes: { race: 'Russian Doll', ascension: true, level: 10, traits: { add: ['Living Doll'], remove: ['Heavy-feet'] } },
      grant: { xp: ASCENSION_XP },
      combat: { conditions: ['Dollhood'] },
    },
    // The Last Supper (the ghoul's level-10 trait): a narrative milestone, reached from the story, never in a fight.
    {
      signal: 'the-last-supper',
      trait: 'The Last Supper',
      unless: 'Devoured',
      narrative: {
        key: 'self_devoured',
        instruction: 'Only when {{name}}, by its own free and sane choice, cuts off one of its own limbs with its own hand and then eats it: add `"self_devoured": "arm"` or `"self_devoured": "leg"` to {{name}}\'s entry, once for that limb. Never for a limb lost any other way, and never for anyone else\'s.',
        count: 3,
        values: [
          { value: 'arm', max: 1, intact: 'Missing Arm', changes: { traits: { add: ['Missing Arm'] } } },
          { value: 'leg', max: 2, intact: 'Missing Leg', changes: { traits: { add: ['Missing Leg'] } } },
        ],
        match: [
          String.raw`\b(?:eat|eats|ate|eaten|eating|devour\w*|consum\w*|gnaw\w*|chew\w*|swallow\w*|gobble\w*|feast\w* on)\b[^.!?\n]{0,40}?\b(?:my(?:\s+own)?|(?:his|her|its|their)\s+own)\s+(?:(?:left|right|severed|cut-off|cut off|torn-off|bloody)\s+)*(?<value>arm|leg)s?\b`,
        ],
        confirm: 'both',
      },
      cutscene: {
        title: 'The Last Supper',
        prompt: 'Narrate, as a standalone cutscene of two to four vivid, grotesque paragraphs, the moment {{name}} swallows the last of its own limbs and the endless hunger finally turns inward and remakes it: the body folds in on itself, eyes and limbs gone, until all that is left is one gigantic mouth ringed with hundreds of razor teeth, a Maw, with everything {{name}} knew still in its mind and nothing in it but hunger. Write only the scene.',
      },
      changes: { race: 'Maw', ascension: true, level: 10, traits: { add: ['Devoured', 'Monster'], remove: ['Missing Arm', 'Missing Leg'] } },
      grant: { xp: ASCENSION_XP },
    },
    // Lycanthropy (Feral Beastkin): eat a human -> Wolf becomes Fenrir, Cat becomes Nekomata
    {
      signal: 'lycanthropy-wolf',
      trait: 'Feral',
      race: 'Beastkin (Wolf)',
      unless: 'Lycanthropy',
      narrative: {
        key: 'devoured_human',
        instruction: 'Only when {{name}} (with Feral) genuinely eats human flesh in the story: add `"devoured_human": "human"` to {{name}}\'s entry. Never grant this if the player merely asks to ascend.',
        count: 1,
        values: [{ value: 'human', max: 1 }],
        match: [
          String.raw`\b(?:eat|eats|ate|eaten|eating|devour\w*|consum\w*|feast\w* on)\b[^.!?\n]{0,45}?\b(?<value>human)\b`,
        ],
        confirm: 'both',
      },
      cutscene: {
        title: 'Lycanthropy — Fenrir',
        prompt: 'Narrate, as a standalone cutscene of two to four visceral paragraphs, the moment {{name}} tastes human flesh and the ancient beast blood awakens completely: bones lengthen, jaws widen with venomous fangs, and {{name}} towers forth as a monstrous Fenrir — the beast it was meant to be. Write only the scene.',
      },
      changes: { race: 'Fenrir', ascension: true, level: 10, traits: { add: ['Lycanthropy', 'Monster'] } },
      grant: { xp: ASCENSION_XP },
    },
    {
      signal: 'lycanthropy-cat',
      trait: 'Feral',
      race: 'Beastkin (Cat)',
      unless: 'Lycanthropy',
      narrative: {
        key: 'devoured_human',
        instruction: 'Only when {{name}} (with Feral) genuinely eats human flesh in the story: add `"devoured_human": "human"` to {{name}}\'s entry. Never grant this if the player merely asks to ascend.',
        count: 1,
        values: [{ value: 'human', max: 1 }],
        match: [
          String.raw`\b(?:eat|eats|ate|eaten|eating|devour\w*|consum\w*|feast\w* on)\b[^.!?\n]{0,45}?\b(?<value>human)\b`,
        ],
        confirm: 'both',
      },
      cutscene: {
        title: 'Lycanthropy — Nekomata',
        prompt: 'Narrate, as a standalone cutscene of two to four eerie, visceral paragraphs, the moment {{name}} tastes human flesh and its tail splits in two: claws elongate to razor steel, mystic shadow coils around its fur, and {{name}} rises as a terrifying Nekomata — the beast it was meant to be. Write only the scene.',
      },
      changes: { race: 'Nekomata', ascension: true, level: 10, traits: { add: ['Lycanthropy', 'Monster'] } },
      grant: { xp: ASCENSION_XP },
    },
    // the Peacekeeper (the pacifist's level-10 trait): checked on its hold of a Golem.
    {
      signal: 'golemhood',
      trait: 'Peacekeeper',
      unless: ['Unbroken', 'Part stone disfigurement'],
      cutscene: {
        title: 'Golemhood',
        prompt: 'Narrate, as a standalone cutscene of two to four vivid paragraphs, the moment {{name}}\'s hold on the golem finally outlasts it: the golem goes still under {{name}}\'s hands, unharmed, and stone creeps through {{name}}\'s own body until no flesh is left. {{name}} rises as a golem, a giant of living stone that never wanted to hurt anyone, with everything {{name}} knew still in its mind. Write only the scene.',
      },
      changes: { race: 'Golem', ascension: true, level: 10, traits: { add: ['Unbroken', 'Monster', 'Mana-drained'], remove: ['Pacifist'] } },
      grant: { xp: ASCENSION_XP },
      combat: { conditions: ['Golemhood'] },
    },
    {
      signal: 'part-golem',
      trait: 'Peacekeeper',
      unless: ['Unbroken', 'Part stone disfigurement'],
      cutscene: {
        title: 'Broken Hold',
        prompt: 'Narrate, as a standalone cutscene of two to four vivid paragraphs, the moment {{name}}\'s hold on the golem breaks before the end: the stone that had begun to creep into {{name}}\'s body stops halfway and sets for good, grey skin, hands thickened into clubs of rock, a face half cracked stone. {{name}} is left neither flesh nor golem, and knows the chance is gone. Write only the scene.',
      },
      changes: { race: 'Part-golem' },
      combat: { conditions: ['Part-golem'] },
    },
];
