# Default ruleset: core rules

Draft, 2026-11-28.

## Goals and baseline

The default ruleset is a stand-alone, d100 skill system where fights are short and lethal, play is simple, and builds come from stats, skills and traits.

- **Balance point:** an average soldier with no build points spent: Body 5, Mind 5, Personality 5, 10 Health, a trained weapon skill of 50.
- **Target fight length:** soldier vs soldier ends in about 3 to 4 rounds.
- Every number below is a starting value, to be tuned in test runs.

## Character

Three stats run 1 to 10 (5 is average). Everything else derives from them.

| Value | Rule | Average soldier |
| --- | --- | --- |
| Body | Strength, agility, toughness | 5 |
| Mind | Wits, knowledge, willpower | 5 |
| Personality | Presence, charm | 5 |
| Health | 5 + Body | 10 |
| Arm / leg Health | Health ÷ 3, rounded down | 3 each |
| Max Fatigue | 10 + (Body + Mind) ÷ 2 | 15 |
| Appearance | Ugly −20, Average 0, Beautiful +20, on social rolls only | Average |

**Skills** run 1 to 99 (capped at 99). A skill starts at its stat × 5, and training adds to it. The average soldier has Body 5 (25) + 25 training = 50 in their weapon.

- Body: weapons, athletics, stealth.
- Mind: spells, lore, perception, first aid.
- Personality: persuade, intimidate, deceive.

**Traits** give each character an identity: a bonus, a special move, or an extra reaction. The trait list and how many a character starts with are still open.

## The roll

Roll d100. A roll equal to or under the target succeeds. Target = skill + modifiers, kept between 1 and 99.

- **01 = critical success.** Always succeeds, whatever the modifiers.
- **100 = critical failure.** Always fails.
- **Attack crit:** double damage. On a targeted limb, it severs the limb (see Damage).
- **Attack fumble:** you lose your minor action next turn.
- **Spell fumble:** the spell fails, its Fatigue is still gained, and you lose your minor action next turn.

## Turns

Each turn, a combatant gets one primary action and one minor action. Players and NPCs have the same limits.

- **Primary:** attack, cast a spell, use an item, wake someone, give first aid.
- **Minor:** move up to 5 yards, stand up, draw, swap or drop an item.
- A primary can be spent as a second minor (two moves). Two attacks in one turn are not allowed unless a trait says so.
- A trait or ability can turn a specific primary action into a minor one.
- **Order:** the side with the highest single Body + Mind acts first, then the sides alternate. Within a side, members act in any order. This keeps it to one LLM call per side per round.

## Attacks and defense

An attack rolls weapon skill minus the target's Defense. A hit deals weapon damage. An average soldier (50) hits light armor (10) 40% of the time, and two hits kill.

**Defense** is passive and comes from armor: none 0, light 10, medium 15, heavy 20.

**Weapons** (starting values):

| Weapon | Damage | Hands | Note |
| --- | --- | --- | --- |
| Unarmed | 1d3 | 1 | |
| Dagger | 1d4+1 | 1 | Can be thrown, 10 yards |
| Sword | 1d6+2 | 1 | |
| Axe / mace | 1d8+1 | 1 | |
| Great weapon | 2d6+1 | 2 | |
| Bow | 1d6+1 | 2 | 50 yards |
| Crossbow | 1d8+2 | 2 | 60 yards, reload costs the minor action |

### Reactions

Reactions are active defenses, and they only come from an item, trait or spell. When one applies, the defender gets an ask pop-up. Each use adds Fatigue, and each has a limit per round.

| Reaction | Source | Uses per round | Fatigue | Effect |
| --- | --- | --- | --- | --- |
| Block | Shield | 3 | 2 | Stops a melee or ranged hit outright |
| Parry | Trait | 1 | 1 | Roll weapon skill. Success stops a melee hit |
| Dodge | Trait | 1 | 1 | Roll Athletics. Success stops a hit |
| Counter-spell | Spell | 1 | 3 | Roll your spell skill. Success cancels a spell being cast |

A critical hit cannot be stopped by a reaction.

### Hit locations and damage

| Target | Penalty | Damage |
| --- | --- | --- |
| Torso (default) | 0 | Main Health |
| Arm or leg | −20 | The limb's Health and main Health both |
| Head | −40 | Main Health, doubled |

- **Crippled:** a limb at 0 Health. A crippled arm drops what it holds and can't be used. A crippled leg leaves you Rooted.
- **Severed:** a critical success on a targeted limb, or one hit dealing at least twice the limb's max Health (6 for the soldier). The limb is lost, and you start Bleeding 2.
- **Death:** main Health at 0 or below means you are Dead.

## Spells and Fatigue

A spell is a primary action. Roll the spell skill, and on a success it takes effect. Its Fatigue is gained whether it succeeds or fails.

- **Fatigue climbs.** Abilities, reactions and hard narrative effort add to it. It is never spent down.
- **Limit:** you can't use something that would take you over max Fatigue. At 8/15, a 3-Fatigue spell is fine. At 13/15, it isn't.
- **Over-exertion:** you can choose to go over max anyway. The effect still happens, then you fall Unconscious.
- **Recovery:** Fatigue does not drop during combat. A short rest halves it, and a long rest clears it.
- **Waking:** an ally within 1 yard can spend a primary action to wake you gently. Getting hit wakes you sharply, with −20 to all rolls until the end of your next turn. Either way, you wake at max Fatigue and can't use abilities until you rest.

Example spells (starting values):

| Spell | Fatigue | Effect |
| --- | --- | --- |
| Fire arrow | 2 | 1d6+1 damage, 30 yards |
| Fireball | 3 | 2d6 damage to everyone within 2 yards of a point, 30 yards |
| Counter-spell | 3 | Reaction: cancels a spell being cast |
| Bind | 3 | Target is Rooted for 2 rounds |

## States

| State | Effect | Ends when |
| --- | --- | --- |
| Unconscious | Can't act or react | Woken (see Spells and Fatigue) |
| Bound | Can't act or move | Freed by someone else |
| Rooted | Can act and attack, but can't move | Duration ends, or leg healed |
| Blinded | −40 to attack. Target and location are rolled at random | Duration ends |
| Prone | Attacks against you get +20. Standing costs the minor action | You stand |
| Stunned | Loses the next primary action | After that turn |
| Bleeding X | Lose X main Health at the start of each of your turns | First aid: a primary action and a successful First Aid roll |
| Silenced | Can't cast spells | Duration ends |
| Crippled arm / leg | Arm unusable / Rooted | Healed |
| Dead | Main Health at 0 or below | Never |

## Progression (the Core Threshold XP template)

These are the numbers of the built-in *Core Threshold XP* template of NPC Book - Progression, played with the Character Sheet's Core rules. Other rulesets set their own.

The game is balanced around **10 levels**. A character starts at level 1 and reaches level 10 after 9 level-ups. Reaching the next level costs that level × 1000 XP.

### What each level-up gives

| New level | Skill points | Attributes | Trait | Ability / spell |
|---|---|---|---|---|
| 2 | 4 | | | |
| 3 | 4 | | 1 | |
| 4 | 4 | | | 1 |
| 5 | 4 | | | |
| 6 | 4 | | 1 | |
| 7 | 4 | | | 1 |
| 8 | 4 | +2 | | |
| 9 | 4 | | 1 | |
| 10 | 4 | | | 1 |
| **Total** | **36** | **+2** | **3** | **3** |

- **Skill points.** One point raises a skill by **5 levels**. Learning a new skill costs 1 point: the skill starts at its baseline (its attribute × 5, so Brawling with Body 5 is 25) and the point makes it 30. A skill can't go above **99**. All 4 points of a level can go into one skill.
- **Attributes.** At level 8 you get 2 points. They can go into one attribute or two.
- **Traits and abilities.** You can't take a non-earnable trait. Requirements are checked: a magic school needs *Magic Capacity*, and a spell needs its school at 20 (low), 40 (mid) or 60 (high).
- **Three maxed skills by level 10.** A starting skill at 50 needs 10 points to reach 99, so three of them need 30 of the 36 points. That leaves 6 points for new skills.

There are no trade-ins at level-up. Each level gives exactly what the table says.

## Starting a character (level 1)

The Core rules' starting character. The plugins don't build or check this: it is the guideline for players, and for the AI making a character that should match the player.

A new player character, or an NPC made to match one, starts with:

| | Start |
|---|---|
| **Attributes** | Body, Mind and Personality start at 5, with **3 points** to add. At creation, no attribute goes above 8 or below 3. Lowering an attribute below 5 gives its points back to spend elsewhere. |
| **Traits** | **2 traits**. Off-limits: every non-earnable trait (Summoned, Short-lived, Undead, Construct, Frost-born, Flame-born, Immaterial: a creature's nature). *Magic Capacity* counts as one of the two. You may also take **1 negative trait**, which gives 3 extra skill points. |
| **Skill points** | **15**, at 5 levels a point. A new skill costs 1 point and starts at its baseline (attribute × 5). At most **6 points in one skill** at creation (baseline + 30, so 55 with the attribute at 5). |
| **Abilities** | **2 abilities or spells**, each meeting its requirements. A low spell needs its school at 20, so a mage starts with *Magic Capacity*, a school skill and two low spells of that school. |

**Trade-ins (at creation only):**
- An ability pick and a trait pick can be swapped one for one. A fighter can take 3 traits and 1 ability, a mage 1 trait (*Magic Capacity*) and 3 spells.
- An unused trait or ability pick becomes **3 skill points**. A character with no magic can turn both ability picks into 6 skill points.
- Skill points and attribute points can't be turned into traits or abilities.

Example: a warrior lowers Personality to 4, which gives 1 more point to spend. They put 3 into Body (8) and 1 into Mind (6). They take Tough and Iron Grip. They spend 15 skill points on Sword +6 (40 → 70), Athletics +5 (40 → 65) and Brawling +4 (40 → 60). They trade both ability picks for 6 more points: Survival +3 (30 → 45) and First Aid +3 (30 → 45).

## Ownership and open points

- **Sheet** owns stats, skills, traits, Health, limb Health, Fatigue and Appearance.
- **Combat** owns turns, actions, Defense, reactions, locations, damage and states.
- **RollDice** owns the d100 roll and the 01 / 100 crit checks.

Open:

- [ ] Trait list, and how many a starting character gets
- [ ] Build points: how many, and their cost per skill point
- [ ] Is the severing threshold (twice limb Health) right?
- [ ] Block's cost (3 per round, 2 Fatigue each): tune in test fights
