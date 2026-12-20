import type { GuessItem } from './guessData';

export interface BankTriviaQuestion {
  id: string;
  question: string;
  options: [string, string, string, string];
  answer: string;
  tag: string;
}

export interface BankEmojiPuzzle {
  id: string;
  emojis: string;
  answer: string;
  categoryHint: string;
}

export interface BankCaptionPrompt {
  id: string;
  wikiTitle: string;
  sceneHint: string;
  winningCaption: string;
  altCaptions: [string, string, string];
}

export interface BankWyrPrompt {
  id: string;
  optionA: string;
  optionB: string;
  crowdPctA: number;
}

export interface BankNhiePrompt {
  id: string;
  statement: string;
}

export interface BankTruthDarePrompt {
  id: string;
  cardKind: 'truth' | 'dare';
  text: string;
}

/**
 * Brand-new Tournament-Exclusive Trivia Bank (ZERO overlap with solo TRIVIA_LIST).
 */
export const TOURNAMENT_TRIVIA_BANK: BankTriviaQuestion[] = [
  { id: 'tt-01', tag: 'Geography', question: 'Which African river is the longest river in the world?', options: ['Congo River', 'Nile River', 'Zambezi River', 'Niger River'], answer: 'Nile River' },
  { id: 'tt-02', tag: 'Science', question: 'What is the chemical symbol for Gold on the periodic table?', options: ['Ag', 'Fe', 'Au', 'Go'], answer: 'Au' },
  { id: 'tt-03', tag: 'Space', question: 'Which planet in our solar system has the most moons?', options: ['Jupiter', 'Saturn', 'Uranus', 'Neptune'], answer: 'Saturn' },
  { id: 'tt-04', tag: 'Sport', question: 'How many minutes are played in a standard rugby union match?', options: ['70 minutes', '80 minutes', '90 minutes', '60 minutes'], answer: '80 minutes' },
  { id: 'tt-05', tag: 'Africa', question: 'Addis Ababa is the capital city of which country?', options: ['Eritrea', 'Ethiopia', 'Sudan', 'Djibouti'], answer: 'Ethiopia' },
  { id: 'tt-06', tag: 'Tech', question: 'What does HTTP stand for on the web?', options: ['HyperText Transfer Protocol', 'High Tech Transmission Process', 'Host Terminal Transfer Path', 'Hyperlink Text Tracking Program'], answer: 'HyperText Transfer Protocol' },
  { id: 'tt-07', tag: 'Music', question: 'Which Nigerian superstar won a Grammy for "Twice as Tall"?', options: ['Wizkid', 'Davido', 'Burna Boy', 'Rema'], answer: 'Burna Boy' },
  { id: 'tt-08', tag: 'Nature', question: 'Which mammal is capable of true sustained flight?', options: ['Flying Squirrel', 'Sugar Glider', 'Bat', 'Colugo'], answer: 'Bat' },
  { id: 'tt-09', tag: 'History', question: 'In which city was the first modern Olympic Games held in 1896?', options: ['Paris', 'Rome', 'Athens', 'London'], answer: 'Athens' },
  { id: 'tt-10', tag: 'Food', question: 'Guacamole’s main ingredient is which fruit?', options: ['Mango', 'Avocado', 'Lime', 'Tomatillo'], answer: 'Avocado' },
  { id: 'tt-11', tag: 'Sport', question: 'Which country won the first ever FIFA World Cup in 1930?', options: ['Brazil', 'Italy', 'Uruguay', 'Argentina'], answer: 'Uruguay' },
  { id: 'tt-12', tag: 'Science', question: 'What gas do plants primarily absorb from the air for photosynthesis?', options: ['Nitrogen', 'Oxygen', 'Carbon Dioxide', 'Hydrogen'], answer: 'Carbon Dioxide' },
  { id: 'tt-13', tag: 'Geography', question: 'Which strait separates Africa from Europe at its narrowest point?', options: ['Strait of Hormuz', 'Strait of Gibraltar', 'Bering Strait', 'Bosphorus Strait'], answer: 'Strait of Gibraltar' },
  { id: 'tt-14', tag: 'Cinema', question: 'Which 2018 Marvel film popularized the phrase "Wakanda Forever"?', options: ['Avengers: Endgame', 'Black Panther', 'Captain Marvel', 'Thor: Ragnarok'], answer: 'Black Panther' },
  { id: 'tt-15', tag: 'Body', question: 'What is the largest internal organ in the human body?', options: ['Heart', 'Kidney', 'Liver', 'Stomach'], answer: 'Liver' },
  { id: 'tt-16', tag: 'Africa', question: 'Which island nation sits off the southeastern coast of Mozambique?', options: ['Mauritius', 'Madagascar', 'Seychelles', 'Comoros'], answer: 'Madagascar' },
  { id: 'tt-17', tag: 'Music', question: 'How many strings does a standard acoustic guitar have?', options: ['4', '5', '6', '8'], answer: '6' },
  { id: 'tt-18', tag: 'Tech', question: 'Which company originally developed the Android operating system before Google bought it?', options: ['Android Inc.', 'Sun Microsystems', 'Nokia', 'Palm'], answer: 'Android Inc.' },
  { id: 'tt-19', tag: 'Astronomy', question: 'How long does light from the Sun take to reach Earth (approximately)?', options: ['8 seconds', '8 minutes', '8 hours', '8 days'], answer: '8 minutes' },
  { id: 'tt-20', tag: 'Sport', question: 'In tennis, what score follows 40–40 when both players tie?', options: ['Advantage', 'Break', 'Deuce', 'Match Point'], answer: 'Deuce' },
  { id: 'tt-21', tag: 'Africa', question: 'Which country is home to Victoria Falls alongside Zambia?', options: ['Namibia', 'Botswana', 'Zimbabwe', 'Malawi'], answer: 'Zimbabwe' },
  { id: 'tt-22', tag: 'Science', question: 'At what temperature are Celsius and Fahrenheit equal?', options: ['0°', '-40°', '-32°', '100°'], answer: '-40°' },
  { id: 'tt-23', tag: 'Math', question: 'What is the sum of the interior angles of any triangle?', options: ['90 degrees', '180 degrees', '270 degrees', '360 degrees'], answer: '180 degrees' },
  { id: 'tt-24', tag: 'Ocean', question: 'Which ocean is the deepest on Earth?', options: ['Atlantic Ocean', 'Indian Ocean', 'Pacific Ocean', 'Southern Ocean'], answer: 'Pacific Ocean' },
  { id: 'tt-25', tag: 'Kenya', question: 'Which rift valley lake in Kenya is a freshwater lake famous for boat rides & hippos?', options: ['Lake Naivasha', 'Lake Magadi', 'Lake Bogoria', 'Lake Elementaita'], answer: 'Lake Naivasha' },
  { id: 'tt-26', tag: 'Sport', question: 'Which NBA superstar famously wore jersey numbers 8 and 24?', options: ['LeBron James', 'Kobe Bryant', 'Stephen Curry', 'Kevin Durant'], answer: 'Kobe Bryant' },
  { id: 'tt-27', tag: 'Language', question: 'What is the most widely spoken native language in the world?', options: ['English', 'Spanish', 'Mandarin Chinese', 'Arabic'], answer: 'Mandarin Chinese' },
  { id: 'tt-28', tag: 'Science', question: 'Which blood type is known as the universal red-cell donor?', options: ['AB+', 'O-', 'O+', 'A-'], answer: 'O-' },
  { id: 'tt-29', tag: 'Music', question: 'Which South African DJ & producer won the Grammy for "Subconsciously"?', options: ['DJ Maphorisa', 'Black Coffee', 'Kabza De Small', 'Master KG'], answer: 'Black Coffee' },
  { id: 'tt-30', tag: 'Cinema', question: 'Which animated Disney film features the song "Hakuna Matata"?', options: ['Aladdin', 'The Lion King', 'Tarzan', 'Encanto'], answer: 'The Lion King' },
  { id: 'tt-31', tag: 'Geography', question: 'Which country spans the most time zones when overseas territories are included?', options: ['Russia', 'United States', 'France', 'Canada'], answer: 'France' },
  { id: 'tt-32', tag: 'Tech', question: 'How many bits make one byte?', options: ['4', '8', '16', '32'], answer: '8' },
  { id: 'tt-33', tag: 'Nature', question: 'Which bird lays the largest egg of any living species?', options: ['Golden Eagle', 'Emu', 'Ostrich', 'Albatross'], answer: 'Ostrich' },
  { id: 'tt-34', tag: 'History', question: 'Who was the first woman to fly solo across the Atlantic Ocean?', options: ['Bessie Coleman', 'Amelia Earhart', 'Harriet Quimby', 'Valentina Tereshkova'], answer: 'Amelia Earhart' },
  { id: 'tt-35', tag: 'Sport', question: 'Which African national team was the first to reach a FIFA World Cup semi-final?', options: ['Senegal', 'Ghana', 'Cameroon', 'Morocco'], answer: 'Morocco' },
  { id: 'tt-36', tag: 'Physics', question: 'What force keeps planets orbiting around the Sun?', options: ['Magnetism', 'Friction', 'Gravity', 'Inertia'], answer: 'Gravity' },
  { id: 'tt-37', tag: 'Food', question: 'Saffron, the world’s most expensive spice, comes from which flower?', options: ['Lavender', 'Crocus', 'Hibiscus', 'Lotus'], answer: 'Crocus' },
  { id: 'tt-38', tag: 'Culture', question: 'Which East African martial and cultural art originates in Angola/Brazil?', options: ['Capoeira', 'Krav Maga', 'Taekwondo', 'Muay Thai'], answer: 'Capoeira' },
  { id: 'tt-39', tag: 'Geography', question: 'Kigali is the famously clean capital city of which East African country?', options: ['Burundi', 'Rwanda', 'Uganda', 'Tanzania'], answer: 'Rwanda' },
  { id: 'tt-40', tag: 'Music', question: 'In music notation, how many beats does a whole note get in 4/4 time?', options: ['1', '2', '3', '4'], answer: '4' },
  { id: 'tt-41', tag: 'Space', question: 'Which planet rotates on its side compared to every other planet?', options: ['Venus', 'Mars', 'Uranus', 'Mercury'], answer: 'Uranus' },
  { id: 'tt-42', tag: 'Sport', question: 'How many players are on the court per basketball team during play?', options: ['4', '5', '6', '7'], answer: '5' },
  { id: 'tt-43', tag: 'Tech', question: 'What programming language runs natively in every modern web browser?', options: ['Python', 'JavaScript', 'C++', 'Ruby'], answer: 'JavaScript' },
  { id: 'tt-44', tag: 'Nature', question: 'Which big cat is famous for being unable to roar, purring instead?', options: ['Lion', 'Tiger', 'Cheetah', 'Jaguar'], answer: 'Cheetah' },
  { id: 'tt-45', tag: 'Kenya', question: 'What Swahili word means "let us all pull together"?', options: ['Hakuna', 'Harambee', 'Jumbo', 'Karibu'], answer: 'Harambee' },
  { id: 'tt-46', tag: 'Science', question: 'What is the hardest naturally occurring mineral on Earth?', options: ['Quartz', 'Topaz', 'Ruby', 'Diamond'], answer: 'Diamond' },
  { id: 'tt-47', tag: 'History', question: 'Which ancient civilization built Machu Picchu in the Andes mountains?', options: ['Maya', 'Aztec', 'Inca', 'Olmec'], answer: 'Inca' },
  { id: 'tt-48', tag: 'Sport', question: 'Which city hosted the 2024 Summer Olympic Games?', options: ['Tokyo', 'Paris', 'Los Angeles', 'London'], answer: 'Paris' },
  { id: 'tt-49', tag: 'Africa', question: 'Which country is the world’s largest producer of cocoa beans?', options: ['Ghana', 'Côte d’Ivoire', 'Nigeria', 'Cameroon'], answer: 'Côte d’Ivoire' },
  { id: 'tt-50', tag: 'Tech', question: 'What does Wi-Fi allow devices to do without physical cables?', options: ['Wireless networking', 'Solar charging', 'Thermal cooling', 'Disk compression'], answer: 'Wireless networking' },
  { id: 'tt-51', tag: 'Science', question: 'Which vitamin is primarily produced when human skin is exposed to sunlight?', options: ['Vitamin A', 'Vitamin C', 'Vitamin D', 'Vitamin K'], answer: 'Vitamin D' },
  { id: 'tt-52', tag: 'Music', question: 'Which Kenyan genre blends Gengetone, Afrobeats, and Swahili lyricism?', options: ['Arbantone', 'Benga', 'Rhumba', 'Taarab'], answer: 'Arbantone' },
  { id: 'tt-53', tag: 'Geography', question: 'What is the smallest independent country on Earth by land area?', options: ['Monaco', 'San Marino', 'Vatican City', 'Malta'], answer: 'Vatican City' },
  { id: 'tt-54', tag: 'Sport', question: 'Which Grand Slam tennis tournament is played on grass courts?', options: ['US Open', 'French Open', 'Wimbledon', 'Australian Open'], answer: 'Wimbledon' },
  { id: 'tt-55', tag: 'Astronomy', question: 'What is the name of the galaxy that contains Earth’s Solar System?', options: ['Andromeda', 'Milky Way', 'Sombrero', 'Whirlpool'], answer: 'Milky Way' },
  { id: 'tt-56', tag: 'Biology', question: 'How many hearts does an octopus possess?', options: ['1', '2', '3', '4'], answer: '3' },
  { id: 'tt-57', tag: 'Food', question: 'Biltong is a spiced dried meat snack originally from which region?', options: ['Southern Africa', 'West Africa', 'Scandinavia', 'Southeast Asia'], answer: 'Southern Africa' },
  { id: 'tt-58', tag: 'Sport', question: 'Which sprinter holds both the 100m and 200m Olympic world records?', options: ['Yohan Blake', 'Usain Bolt', 'Justin Gatlin', 'Noah Lyles'], answer: 'Usain Bolt' },
  { id: 'tt-59', tag: 'Math', question: 'What is the only even prime number?', options: ['0', '2', '4', '6'], answer: '2' },
  { id: 'tt-60', tag: 'Africa', question: 'Windhoek is the capital city of which southwestern African country?', options: ['Angola', 'Botswana', 'Namibia', 'Zambia'], answer: 'Namibia' },
];

/**
 * Brand-new Tournament-Exclusive Emoji Puzzles (0% overlap with solo EMOJI_200_LIST).
 */
export const TOURNAMENT_EMOJI_BANK: BankEmojiPuzzle[] = [
  { id: 'te-01', emojis: '🕷️🕸️🏙️', answer: 'Spider-Man', categoryHint: 'Hero Movie' },
  { id: 'te-02', emojis: '🧊🚢💔', answer: 'Titanic', categoryHint: 'Classic Film' },
  { id: 'te-03', emojis: '🦇🌃🃏', answer: 'The Dark Knight', categoryHint: 'Hero Movie' },
  { id: 'te-04', emojis: '🦁👑🌅', answer: 'The Lion King', categoryHint: 'Animation' },
  { id: 'te-05', emojis: '⚡👓🦉', answer: 'Harry Potter', categoryHint: 'Fantasy' },
  { id: 'te-06', emojis: '🐼🥋🥟', answer: 'Kung Fu Panda', categoryHint: 'Animation' },
  { id: 'te-07', emojis: '❄️👸⛄', answer: 'Frozen', categoryHint: 'Animation' },
  { id: 'te-08', emojis: '🔎🐠🌊', answer: 'Finding Nemo', categoryHint: 'Animation' },
  { id: 'te-09', emojis: '🦖🌴🚙', answer: 'Jurassic Park', categoryHint: 'Sci-Fi Film' },
  { id: 'te-10', emojis: '🚀🤠🧸', answer: 'Toy Story', categoryHint: 'Animation' },
  { id: 'te-11', emojis: '👠🎃🕛', answer: 'Cinderella', categoryHint: 'Fairy Tale' },
  { id: 'te-12', emojis: '🎈🏠👴', answer: 'Up', categoryHint: 'Pixar Film' },
  { id: 'te-13', emojis: '💎🧤🫰', answer: 'Avengers', categoryHint: 'Marvel Film' },
  { id: 'te-14', emojis: '🏎️💨🔥', answer: 'Fast & Furious', categoryHint: 'Action Film' },
  { id: 'te-15', emojis: '🌙🚶🕺', answer: 'Moonwalk', categoryHint: 'Iconic Dance' },
  { id: 'te-16', emojis: '🐝👑🍋', answer: 'Beyoncé', categoryHint: 'Music Star' },
  { id: 'te-17', emojis: '☕🍰🇮🇹', answer: 'Tiramisu', categoryHint: 'Dessert' },
  { id: 'te-18', emojis: '🌮🌶️🇲🇽', answer: 'Mexican Food', categoryHint: 'Cuisine' },
  { id: 'te-19', emojis: '🍣🥢🇯🇵', answer: 'Sushi', categoryHint: 'Cuisine' },
  { id: 'te-20', emojis: '🥐☕🇫🇷', answer: 'Parisian Breakfast', categoryHint: 'Cuisine' },
  { id: 'te-21', emojis: '🌴🍍🏖️', answer: 'Tropical Vacation', categoryHint: 'Travel' },
  { id: 'te-22', emojis: '🌧️🌈💰', answer: 'Pot of Gold', categoryHint: 'Phrase' },
  { id: 'te-23', emojis: '⏳💸🕒', answer: 'Time is Money', categoryHint: 'Proverb' },
  { id: 'te-24', emojis: '📚🐛🍎', answer: 'Bookworm', categoryHint: 'Compound Word' },
  { id: 'te-25', emojis: '🔥🐕🌭', answer: 'Hot Dog', categoryHint: 'Food Word' },
  { id: 'te-26', emojis: '⭐🐟🌊', answer: 'Sea Star', categoryHint: 'Ocean Life' },
  { id: 'te-27', emojis: '🌞🌻💛', answer: 'Sunflower', categoryHint: 'Plant' },
  { id: 'te-28', emojis: '🍞🧈🍯', answer: 'Honey Toast', categoryHint: 'Breakfast' },
  { id: 'te-29', emojis: '🌙🥛🍪', answer: 'Midnight Snack', categoryHint: 'Lifestyle' },
  { id: 'te-30', emojis: '🎧🏃‍♂️💨', answer: 'Morning Jog', categoryHint: 'Activity' },
  { id: 'te-31', emojis: '🎤🎶🚿', answer: 'Shower Singing', categoryHint: 'Habit' },
  { id: 'te-32', emojis: '📸✨❤️', answer: 'Viral Post', categoryHint: 'Social Media' },
  { id: 'te-33', emojis: '🔕😴⏰', answer: 'Oversleeping', categoryHint: 'Morning Fail' },
  { id: 'te-34', emojis: '🧊☕🥤', answer: 'Iced Latte', categoryHint: 'Drink' },
  { id: 'te-35', emojis: '🍗🍚🌿', answer: 'Chicken Pilau', categoryHint: 'Kenyan Dish' },
  { id: 'te-36', emojis: '🥥🐟🍛', answer: 'Samaki wa Kupaka', categoryHint: 'Coastal Dish' },
  { id: 'te-37', emojis: '🚂🌉🇬🇧', answer: 'Hogwarts Express', categoryHint: 'Fantasy Train' },
  { id: 'te-38', emojis: '🌋💍🧙', answer: 'Lord of the Rings', categoryHint: 'Epic Fantasy' },
  { id: 'te-39', emojis: '🛸👦🚲', answer: 'E.T.', categoryHint: 'Classic Sci-Fi' },
  { id: 'te-40', emojis: '🦈🏖️🚨', answer: 'Jaws', categoryHint: 'Classic Thriller' },
  { id: 'te-41', emojis: '🕶️💊🟢', answer: 'The Matrix', categoryHint: 'Sci-Fi Film' },
  { id: 'te-42', emojis: '🧠🌀🛌', answer: 'Inception', categoryHint: 'Dream Heist' },
  { id: 'te-43', emojis: '🥊🔔🏆', answer: 'Rocky', categoryHint: 'Sports Film' },
  { id: 'te-44', emojis: '🎻🛳️❄️', answer: 'Polar Express', categoryHint: 'Holiday Film' },
  { id: 'te-45', emojis: '👻🚫🔫', answer: 'Ghostbusters', categoryHint: 'Comedy Sci-Fi' },
  { id: 'te-46', emojis: '🪙🎮🍄', answer: 'Super Mario', categoryHint: 'Video Game' },
  { id: 'te-47', emojis: '🧱🟩⛏️', answer: 'Minecraft', categoryHint: 'Video Game' },
  { id: 'te-48', emojis: '🏝️✈️🪂', answer: 'Battle Royale', categoryHint: 'Game Mode' },
  { id: 'te-49', emojis: '🎯🏆🎥', answer: 'Super Tournament', categoryHint: 'App Arena' },
  { id: 'te-50', emojis: '🐍🪜🎲', answer: 'Snakes & Ladders', categoryHint: 'Board Game' },
  { id: 'te-51', emojis: '👑♟️🧠', answer: 'Checkmate', categoryHint: 'Board Game' },
  { id: 'te-52', emojis: '🌍✈️🧳', answer: 'World Traveler', categoryHint: 'Lifestyle' },
  { id: 'te-53', emojis: '🎺🥁🎷', answer: 'Jazz Band', categoryHint: 'Music' },
  { id: 'te-54', emojis: '🎂🥳🎁', answer: 'Surprise Party', categoryHint: 'Celebration' },
  { id: 'te-55', emojis: '⚽🥅🧤', answer: 'Penalty Shootout', categoryHint: 'Sports' },
  { id: 'te-56', emojis: '🦁🦓🦏', answer: 'Safari Drive', categoryHint: 'Travel' },
  { id: 'te-57', emojis: '🐝🌼🍯', answer: 'Honeycomb', categoryHint: 'Nature' },
  { id: 'te-58', emojis: '🌧️☕📖', answer: 'Cozy Evening', categoryHint: 'Mood' },
  { id: 'te-59', emojis: '🗽🍕🚕', answer: 'New York City', categoryHint: 'World City' },
  { id: 'te-60', emojis: '🍣🚄🗾', answer: 'Tokyo Express', categoryHint: 'Japan Trip' },
];

/**
 * Brand-new Tournament-Exclusive Caption This! rounds (paired with funny/expressive Wikimedia photos).
 */
export const TOURNAMENT_CAPTION_BANK: BankCaptionPrompt[] = [
  {
    id: 'tc-01',
    wikiTitle: 'Alpaca',
    sceneHint: 'Fluffy alpaca staring straight into the camera',
    winningCaption: 'Me reading the group chat at 2 AM without replying',
    altCaptions: [
      'When your alarm rings 5 minutes after you finally fell asleep',
      'Trying to remember if you locked the front door',
      'Looking at the waiter walking past with someone else’s food',
    ],
  },
  {
    id: 'tc-02',
    wikiTitle: 'Grumpy_Cat',
    sceneHint: 'Deadpan cat face glaring intensely',
    winningCaption: 'My face when Monday arrives faster than expected',
    altCaptions: [
      'Waiting for your phone battery to hit 100%',
      'Watching someone spoil the movie you planned to watch',
      'When Wi-Fi disconnects on the final question',
    ],
  },
  {
    id: 'tc-03',
    wikiTitle: 'Quokka',
    sceneHint: 'Smiling happy quokka looking stoked',
    winningCaption: 'Me after getting paid before rent & bills appear',
    altCaptions: [
      'Finding crispy fries at the bottom of the bag',
      'When the teacher cancels the 8 AM class',
      'Seeing "Your package has been delivered" on the phone',
    ],
  },
  {
    id: 'tc-04',
    wikiTitle: 'Raccoon',
    sceneHint: 'Raccoon peeking playfully around a corner',
    winningCaption: 'Sneaking to the fridge at 1:47 AM trying not to wake anyone',
    altCaptions: [
      'Checking who viewed your status in the first 30 seconds',
      'Quietly leaving the video call before extra work starts',
      'Hiding the last slice of cake behind vegetables',
    ],
  },
  {
    id: 'tc-05',
    wikiTitle: 'Bactrian_camel',
    sceneHint: 'Camel giving a dramatic side-eye look',
    winningCaption: 'When someone says "I am 5 minutes away" while still showering',
    altCaptions: [
      'Listening to a friend’s story you already heard twice',
      'Pretending to be shocked when you guessed the plot twist',
      'Reading a "short update" email that is 9 paragraphs long',
    ],
  },
  {
    id: 'tc-06',
    wikiTitle: 'Emperor_penguin',
    sceneHint: 'Group of penguins sliding across the ice',
    winningCaption: 'Squad rushing to the table the second Nyama Choma lands',
    altCaptions: [
      'Everyone leaving the office at exactly 5:00 PM',
      'Running back inside because you forgot your umbrella',
      'The whole team chasing an easy bonus round',
    ],
  },
  {
    id: 'tc-07',
    wikiTitle: 'Koala',
    sceneHint: 'Sleepy koala hugging a tree branch tight',
    winningCaption: 'Holding onto my pillow for dear life after a long weekend',
    altCaptions: [
      'Refusing to leave bed when outside is freezing cold',
      'Protecting my phone charger at a house party',
      'Me clinging to 1st place in Round 6 by 15 points',
    ],
  },
  {
    id: 'tc-08',
    wikiTitle: 'Chimpanzee',
    sceneHint: 'Mind-blown chimp looking wildly surprised',
    winningCaption: 'Watching your friend actually get all 20 questions right',
    altCaptions: [
      'Checking your bank balance after saying "treat yourself"',
      'Realizing the exam had questions on the back page too',
      'Opening the front camera by accident while lying down',
    ],
  },
  {
    id: 'tc-09',
    wikiTitle: 'Giant_panda',
    sceneHint: 'Panda tumbling hilariously down a grassy hill',
    winningCaption: 'My new year fitness plan by the second week of January',
    altCaptions: [
      'Walking smoothly until you step on one loose shoelace',
      'Trying to act calm right after dropping your phone',
      'Sliding into weekend mode without finishing Friday tasks',
    ],
  },
  {
    id: 'tc-10',
    wikiTitle: 'Meerkat',
    sceneHint: 'Three meerkats standing upright on alert',
    winningCaption: 'Everyone turning around when a spoon drops in a quiet house',
    altCaptions: [
      'Waiting for your best friend to spill the weekend tea',
      'Checking out the door when food delivery arrives early',
      'Trying to spot the referee decision on VAR',
    ],
  },
  {
    id: 'tc-11',
    wikiTitle: 'Pufferfish',
    sceneHint: 'Puffed-up fish looking completely stunned',
    winningCaption: 'Holding in a laugh when things are supposed to be serious',
    altCaptions: [
      'After eating three plates at a family buffet',
      'Trying not to blink during an intense staring contest',
      'Waiting for your joke to finally land in the group',
    ],
  },
  {
    id: 'tc-12',
    wikiTitle: 'Pug',
    sceneHint: 'Pug tilting head with confused big eyes',
    winningCaption: 'Me trying to understand what the Sheng word meant',
    altCaptions: [
      'Hearing your name suddenly mentioned across the room',
      'Trying to solve math before coffee has kicked in',
      'Staring at the GPS after it says "recalculating route"',
    ],
  },
  {
    id: 'tc-13',
    wikiTitle: 'Lama_glama',
    sceneHint: 'Llama chewing calmly while chaos happens behind',
    winningCaption: 'Minding my own business while the leaderboard goes wild',
    altCaptions: [
      'Enjoying snacks while watching everyone argue over trivia',
      'Keeping calm with 2 seconds left on the tournament clock',
      'Vibing softly in the back seat during road trip debates',
    ],
  },
  {
    id: 'tc-14',
    wikiTitle: 'Macaque',
    sceneHint: 'Macaque soaking warmly in a steaming hot spring',
    winningCaption: 'Finally resting after winning all 6 rounds of the Cup',
    altCaptions: [
      'Peace of mind once all weekend chores are done',
      'Hot shower thoughts after losing by 5 points',
      'Chilling on Sunday evening pretending Monday is optional',
    ],
  },
  {
    id: 'tc-15',
    wikiTitle: 'Shoebill',
    sceneHint: 'Giant tall shoebill bird staring without blinking',
    winningCaption: 'The host watching players lock answers in the final 3 seconds',
    altCaptions: [
      'Staring at the microwave waiting for 10 seconds to finish',
      'Waiting silently for your friend to send back the money',
      'Teacher waiting for the room to stop whispering',
    ],
  },
  {
    id: 'tc-16',
    wikiTitle: 'Squirrel',
    sceneHint: 'Squirrel stuffing its cheeks full with snacks',
    winningCaption: 'Packing snacks into the cinema like you haven’t eaten in weeks',
    altCaptions: [
      'Saving 12 tabs of stuff you will definitely read later',
      'Protecting your chips before anyone asks for one',
      'Charging every device right before a power outage',
    ],
  },
  {
    id: 'tc-17',
    wikiTitle: 'Sea_otter',
    sceneHint: 'Two sea otters floating holding paws in water',
    winningCaption: 'You and your co-host celebrating an undefeated tournament run',
    altCaptions: [
      'Refusing to let go of bestie at a crowded festival',
      'Teammates locking in the exact same answer at the buzzer',
      'Drifting peacefully away from responsibilities this Friday',
    ],
  },
  {
    id: 'tc-18',
    wikiTitle: 'Hedgehog',
    sceneHint: 'Tiny hedgehog curled inside a coffee mug',
    winningCaption: 'Me needing double espresso before starting Round 1',
    altCaptions: [
      'Trying to fit into jeans washed on high heat',
      'Cozy under three blankets during rainy Nairobi weather',
      'Mood every weekday morning before 9:00 AM',
    ],
  },
  {
    id: 'tc-19',
    wikiTitle: 'Sloth',
    sceneHint: 'Sloth hanging upside down waving slowly',
    winningCaption: 'Saying "On my way!" while still looking for clean socks',
    altCaptions: [
      'My internet speed right before clicking the right option',
      'Friday afternoon energy at 4:45 PM',
      'Taking 14.9 seconds of the 15-second question timer',
    ],
  },
  {
    id: 'tc-20',
    wikiTitle: 'Kangaroo',
    sceneHint: 'Muscular kangaroo striking a champion pose',
    winningCaption: 'Walking into the lobby right after winning Super Champion 🏆',
    altCaptions: [
      'Flexing after finishing Tap Battle with 190 taps',
      'Me opening the front door after one gym session',
      'Showing up early for once and expecting applause',
    ],
  },
];

/**
 * Brand-new Tournament-Exclusive Would You Rather Dilemmas (0% overlap with solo WYR_200_LIST).
 */
export const TOURNAMENT_WYR_BANK: BankWyrPrompt[] = [
  { id: 'tw-01', optionA: 'Free lifetime flights anywhere', optionB: 'Free 5-star chef meals forever', crowdPctA: 64 },
  { id: 'tw-02', optionA: 'Teleport instantly anywhere', optionB: 'Slow down time by 10x anytime', crowdPctA: 58 },
  { id: 'tw-03', optionA: 'Start every morning at $500 richer', optionB: 'Win $2,000,000 once right now', crowdPctA: 41 },
  { id: 'tw-04', optionA: 'Only listen to live concert versions', optionB: 'Only watch movies without soundtracks', crowdPctA: 83 },
  { id: 'tw-05', optionA: 'Have battery never drop below 50%', optionB: 'Have unlimited 10Gbps data everywhere', crowdPctA: 39 },
  { id: 'tw-06', optionA: 'Master 5 musical instruments overnight', optionB: 'Speak 5 new languages fluently today', crowdPctA: 29 },
  { id: 'tw-07', optionA: 'Win Olympic gold in athletics', optionB: 'Star in a blockbuster trilogy', crowdPctA: 47 },
  { id: 'tw-08', optionA: 'Spend a month on a yacht in Mombasa', optionB: 'Spend a month in a Swiss ski chalet', crowdPctA: 67 },
  { id: 'tw-09', optionA: 'Know the exact outcome of any match before kickoff', optionB: 'Never lose a coin flip or rock-paper-scissors', crowdPctA: 78 },
  { id: 'tw-10', optionA: 'Cook restaurant-level dishes from anything', optionB: 'Parallel park perfectly in one smooth try always', crowdPctA: 86 },
  { id: 'tw-11', optionA: 'Only drink hot chai in 35°C sun', optionB: 'Only eat frozen sorbet in cold rain', crowdPctA: 52 },
  { id: 'tw-12', optionA: 'Never sit in traffic again anywhere', optionB: 'Never stand in an airport queue again', crowdPctA: 73 },
  { id: 'tw-13', optionA: 'Your laugh echoes loudly across buildings', optionB: 'Your sneeze sounds like a car horn', crowdPctA: 61 },
  { id: 'tw-14', optionA: 'Live in a futuristic smart penthouse', optionB: 'Live in a cozy lakeside villa with zero neighbors', crowdPctA: 44 },
  { id: 'tw-15', optionA: 'Have a personal drone carrying your bags', optionB: 'Have sneakers that boost jumping by 3x', crowdPctA: 56 },
  { id: 'tw-16', optionA: 'Replay your favorite childhood memory anytime', optionB: 'Preview 10 minutes of your life 10 years ahead', crowdPctA: 49 },
  { id: 'tw-17', optionA: 'Unlimited matatu & Uber rides free', optionB: 'Free grocery delivery for life', crowdPctA: 26 },
  { id: 'tw-18', optionA: 'Adopt a playful baby cheetah (safely trained)', optionB: 'Adopt a super-smart talking raven', crowdPctA: 71 },
  { id: 'tw-19', optionA: 'Sleep only 3 hours and feel 100% rested', optionB: 'Eat anything without ever gaining weight', crowdPctA: 54 },
  { id: 'tw-20', optionA: 'Invent a hit dance trend worldwide', optionB: 'Write a chart-topping song chorus', crowdPctA: 34 },
  { id: 'tw-21', optionA: 'Explore the deepest ocean trench safely', optionB: 'Walk on the surface of the Moon', crowdPctA: 77 },
  { id: 'tw-22', optionA: 'Always have exact change in your pocket', optionB: 'Always get the window seat automatically', crowdPctA: 51 },
  { id: 'tw-23', optionA: 'Have zero ads on every screen forever', optionB: 'Skip every loading screen forever', crowdPctA: 69 },
  { id: 'tw-24', optionA: 'Host the biggest live music festival', optionB: 'Referee a World Cup Final', crowdPctA: 63 },
];

/**
 * Brand-new Tournament-Exclusive Never Have I Ever Statements.
 */
export const TOURNAMENT_NHIE_BANK: BankNhiePrompt[] = [
  { id: 'tn-01', statement: 'Never have I ever joined a live game call in pajamas pretending I was dressed up.' },
  { id: 'tn-02', statement: 'Never have I ever refreshed a leaderboard five times hoping my rival missed a point.' },
  { id: 'tn-03', statement: 'Never have I ever blamed lag or Wi-Fi after tapping the wrong option.' },
  { id: 'tn-04', statement: 'Never have I ever sent a voice note longer than four minutes.' },
  { id: 'tn-05', statement: 'Never have I ever muted a group chat for one full year.' },
  { id: 'tn-06', statement: 'Never have I ever rehearsed a comeback hours after the debate already ended.' },
  { id: 'tn-07', statement: 'Never have I ever yelled at the TV during a football penalty shootout.' },
  { id: 'tn-08', statement: 'Never have I ever set seven alarms five minutes apart and slept past all seven.' },
  { id: 'tn-09', statement: 'Never have I ever laughed right in the middle of a serious Zoom or meeting.' },
  { id: 'tn-10', statement: 'Never have I ever eaten chapati or pizza straight from the fridge for breakfast.' },
  { id: 'tn-11', statement: 'Never have I ever typed a long reply, deleted the whole thing, and just sent "ok".' },
  { id: 'tn-12', statement: 'Never have I ever pretended to recognize someone in town until they walked away.' },
  { id: 'tn-13', statement: 'Never have I ever started packing a suitcase two hours before the trip.' },
  { id: 'tn-14', statement: 'Never have I ever rewatched a highlight clip ten times in a row.' },
  { id: 'tn-15', statement: 'Never have I ever missed my stop because I was glued to my phone.' },
  { id: 'tn-16', statement: 'Never have I ever confidently given someone completely wrong directions.' },
  { id: 'tn-17', statement: 'Never have I ever ordered dessert first before deciding on the main meal.' },
  { id: 'tn-18', statement: 'Never have I ever promised "I’m leaving right now" while still in a towel.' },
  { id: 'tn-19', statement: 'Never have I ever stayed awake till sunrise finishing a game or series.' },
  { id: 'tn-20', statement: 'Never have I ever put on sunglasses indoors just to look cool.' },
  { id: 'tn-21', statement: 'Never have I ever cheered for the underdog team purely to annoy my friends.' },
  { id: 'tn-22', statement: 'Never have I ever tried cooking from a TikTok recipe and invented a brand new dish.' },
  { id: 'tn-23', statement: 'Never have I ever accidentally played loud audio at maximum volume in public.' },
  { id: 'tn-24', statement: 'Never have I ever celebrated winning a round before checking the tie-breaker.' },
];

/**
 * Brand-new Tournament-Exclusive Truth or Dare Challenge Prompts.
 */
export const TOURNAMENT_TRUTH_DARE_BANK: BankTruthDarePrompt[] = [
  { id: 'td-01', cardKind: 'truth', text: 'Who in this tournament lobby would you trust least as your quiz partner?' },
  { id: 'td-02', cardKind: 'dare', text: 'Do your best 5-second championship celebration face right now on camera!' },
  { id: 'td-03', cardKind: 'truth', text: 'What is the most embarrassing song you know every single lyric to?' },
  { id: 'td-04', cardKind: 'dare', text: 'Drop a 🔥 hype message in the tournament chat cheering your rivals!' },
  { id: 'td-05', cardKind: 'truth', text: 'Have you ever rage-quit a game and claimed your battery died?' },
  { id: 'td-06', cardKind: 'dare', text: 'Keep a serious poker face without blinking until this 15s timer ends!' },
  { id: 'td-07', cardKind: 'truth', text: 'What was your worst wrong answer in a game that you still remember?' },
  { id: 'td-08', cardKind: 'dare', text: 'Strike a superhero pose and shout your winner slogan!' },
  { id: 'td-09', cardKind: 'truth', text: 'Who is your biggest rival in this tournament room right now?' },
  { id: 'td-10', cardKind: 'dare', text: 'Give a 5-second dramatic sports commentary of yourself tapping the screen!' },
  { id: 'td-11', cardKind: 'truth', text: 'Which food combo do you secretly love that everyone else finds weird?' },
  { id: 'td-12', cardKind: 'dare', text: 'Flash two thumbs-up and wink toward the camera before locking in!' },
  { id: 'td-13', cardKind: 'truth', text: 'What is the longest streak you’ve ever kept without breaking a promise?' },
  { id: 'td-14', cardKind: 'dare', text: 'Type the name of your favorite Kenyan city backwards in the spectator bar!' },
  { id: 'td-15', cardKind: 'truth', text: 'If you win this Super Cup, who will you brag to first?' },
  { id: 'td-16', cardKind: 'dare', text: 'Hum 4 notes of your favorite anthem while waiting for the next card!' },
  { id: 'td-17', cardKind: 'truth', text: 'What is one skill you pretend to be much better at than you really are?' },
  { id: 'td-18', cardKind: 'dare', text: 'Do a victory clap above your head like a stadium crowd!' },
  { id: 'td-19', cardKind: 'truth', text: 'What was the funniest misunderstanding you had this month?' },
  { id: 'td-20', cardKind: 'dare', text: 'Name 3 African capitals out loud before tapping Completed!' },
  { id: 'td-21', cardKind: 'truth', text: 'Do you think luck or pure speed wins most tournaments?' },
  { id: 'td-22', cardKind: 'dare', text: 'Show an everyday object next to you on camera for 3 seconds!' },
  { id: 'td-23', cardKind: 'truth', text: 'Which app on your phone eats up most of your screen time?' },
  { id: 'td-24', cardKind: 'dare', text: 'Predict your exact final rank out loud before Round 6 ends!' },
];

/**
 * Curated offline/fallback Tournament-Exclusive visual items (STRICTLY ZERO overlap with solo guessData.ts).
 * Used alongside live Wikipedia dynamic discovery so offline/throttled scenarios stay 100% unique.
 */
export const TOURNAMENT_EXCLUSIVE_FALLBACK_VISUALS: Record<
  | 'tour-faces-world'
  | 'tour-faces-football'
  | 'tour-logos-brands'
  | 'tour-world-places'
  | 'tour-wild-earth'
  | 'tour-flags-territories',
  GuessItem[]
> = {
  'tour-faces-world': [
    { id: 'tfw-1', answer: 'Andrew Garfield', clue: 'British-American Spider-Man & Tick, Tick... Boom! actor', wikiTitle: 'Andrew Garfield', source: 'wikipedia', isPerson: true, gender: 'man' },
    { id: 'tfw-2', answer: 'Saoirse Ronan', clue: 'Four-time Oscar-nominated Irish actress', wikiTitle: 'Saoirse Ronan', source: 'wikipedia', isPerson: true, gender: 'woman' },
    { id: 'tfw-3', answer: 'Oscar Isaac', clue: 'Guatemalan-American Dune & Moon Knight star', wikiTitle: 'Oscar Isaac', source: 'wikipedia', isPerson: true, gender: 'man' },
    { id: 'tfw-4', answer: 'Greta Gerwig', clue: 'Director & writer of Barbie and Lady Bird', wikiTitle: 'Greta Gerwig', source: 'wikipedia', isPerson: true, gender: 'woman' },
    { id: 'tfw-5', answer: 'Ayo Edebiri', clue: 'Emmy-winning comedy actress · The Bear', wikiTitle: 'Ayo Edebiri', source: 'wikipedia', isPerson: true, gender: 'woman' },
    { id: 'tfw-6', answer: 'Dev Patel', clue: 'British star · Slumdog Millionaire & Monkey Man', wikiTitle: 'Dev Patel', source: 'wikipedia', isPerson: true, gender: 'man' },
    { id: 'tfw-7', answer: 'Sabrina Carpenter', clue: 'Pop singer · Espresso & Short n’ Sweet', wikiTitle: 'Sabrina Carpenter', source: 'wikipedia', isPerson: true, gender: 'woman' },
    { id: 'tfw-8', answer: 'Daniel Radcliffe', clue: 'British actor · Harry Potter franchise star', wikiTitle: 'Daniel Radcliffe', source: 'wikipedia', isPerson: true, gender: 'man' },
    { id: 'tfw-9', answer: 'Raye', clue: 'Record-breaking BRIT Award-winning UK singer', wikiTitle: 'Raye (singer)', source: 'wikipedia', isPerson: true, gender: 'woman' },
    { id: 'tfw-10', answer: 'Ayra Starr', clue: 'Nigerian Afrobeats hitmaker · Rush', wikiTitle: 'Ayra Starr', source: 'wikipedia', isPerson: true, gender: 'woman' },
    { id: 'tfw-11', answer: 'Asake', clue: 'Nigerian Afrobeats hitmaker · Mr. Money', wikiTitle: 'Asake', source: 'wikipedia', isPerson: true, gender: 'man' },
    { id: 'tfw-12', answer: 'Omah Lay', clue: 'Nigerian Afro-fusion hitmaker · Boy Alone', wikiTitle: 'Omah Lay', source: 'wikipedia', isPerson: true, gender: 'man' },
    { id: 'tfw-13', answer: 'Bien', clue: 'Kenyan Afro-pop star · Sauti Sol vocalist', wikiTitle: 'Bien-Aimé Baraza', source: 'wikipedia', isPerson: true, gender: 'man' },
    { id: 'tfw-14', answer: 'Khaligraph Jones', clue: 'Kenyan hip-hop heavyweight · Papa Jones', wikiTitle: 'Khaligraph Jones', source: 'wikipedia', isPerson: true, gender: 'man' },
    { id: 'tfw-15', answer: 'Mary Moraa', clue: 'Kenyan World Champion 800m track star', wikiTitle: 'Mary Moraa', source: 'wikipedia', isPerson: true, gender: 'woman' },
    { id: 'tfw-16', answer: 'Jannik Sinner', clue: 'Italian Grand Slam champion tennis player', wikiTitle: 'Jannik Sinner', source: 'wikipedia', isPerson: true, gender: 'man' },
    { id: 'tfw-17', answer: 'Lando Norris', clue: 'British McLaren Formula 1 race winner', wikiTitle: 'Lando Norris', source: 'wikipedia', isPerson: true, gender: 'man' },
    { id: 'tfw-18', answer: 'Hellen Obiri', clue: 'Kenyan two-time World 5000m & marathon champion', wikiTitle: 'Hellen Obiri', source: 'wikipedia', isPerson: true, gender: 'woman' },
    { id: 'tfw-19', answer: 'Beatrice Chebet', clue: 'Kenyan Olympic double distance champion', wikiTitle: 'Beatrice Chebet', source: 'wikipedia', isPerson: true, gender: 'woman' },
    { id: 'tfw-20', answer: 'Matt Damon', clue: 'Good Will Hunting & The Martian star', wikiTitle: 'Matt Damon', source: 'wikipedia', isPerson: true, gender: 'man' },
    { id: 'tfw-21', answer: 'Emily Blunt', clue: 'British-American Oppenheimer & A Quiet Place actress', wikiTitle: 'Emily Blunt', source: 'wikipedia', isPerson: true, gender: 'woman' },
    { id: 'tfw-22', answer: 'Ryan Gosling', clue: 'La La Land & Drive actor', wikiTitle: 'Ryan Gosling', source: 'wikipedia', isPerson: true, gender: 'man' },
    { id: 'tfw-23', answer: 'Rosalía', clue: 'Spanish Grammy-winning Motomami singer', wikiTitle: 'Rosalía (singer)', source: 'wikipedia', isPerson: true, gender: 'woman' },
    { id: 'tfw-24', answer: 'Kylie Minogue', clue: 'Australian pop & dance music icon', wikiTitle: 'Kylie Minogue', source: 'wikipedia', isPerson: true, gender: 'woman' },
  ],
  'tour-faces-football': [
    { id: 'tff-1', answer: 'Asisat Oshoala', clue: 'Nigeria · Six-time African Women’s Footballer of the Year', wikiTitle: 'Asisat Oshoala', source: 'wikipedia', isFootballer: true, isPerson: true, gender: 'woman' },
    { id: 'tff-2', answer: 'Barbra Banda', clue: 'Zambia · Olympic hat-trick sensation & NWSL MVP', wikiTitle: 'Barbra Banda', source: 'wikipedia', isFootballer: true, isPerson: true, gender: 'woman' },
    { id: 'tff-3', answer: 'Marta', clue: 'Brazil · Six-time FIFA World Player of the Year', wikiTitle: 'Marta (footballer)', source: 'wikipedia', isFootballer: true, isPerson: true, gender: 'woman' },
    { id: 'tff-4', answer: 'Ada Hegerberg', clue: 'Norway · First ever Ballon d’Or Féminin winner', wikiTitle: 'Ada Hegerberg', source: 'wikipedia', isFootballer: true, isPerson: true, gender: 'woman' },
    { id: 'tff-5', answer: 'Aitana Bonmatí', clue: 'Spain · Ballon d’Or Féminin winner', wikiTitle: 'Aitana Bonmatí', source: 'wikipedia', isFootballer: true, isPerson: true, gender: 'woman' },
    { id: 'tff-6', answer: 'Lauren James', clue: 'England · Dynamic Lionesses forward', wikiTitle: 'Lauren James', source: 'wikipedia', isFootballer: true, isPerson: true, gender: 'woman' },
    { id: 'tff-7', answer: 'Michael Olunga', clue: 'Kenya · Harambee Stars captain & striker', wikiTitle: 'Michael Olunga', source: 'wikipedia', isFootballer: true, isPerson: true, gender: 'man' },
    { id: 'tff-8', answer: 'MacDonald Mariga', clue: 'Kenya · First Kenyan to win the UEFA Champions League', wikiTitle: 'McDonald Mariga', source: 'wikipedia', isFootballer: true, isPerson: true, gender: 'man' },
    { id: 'tff-9', answer: 'Dennis Oliech', clue: 'Kenya · Legendary Harambee Stars striker', wikiTitle: 'Dennis Oliech', source: 'wikipedia', isFootballer: true, isPerson: true, gender: 'man' },
    { id: 'tff-10', answer: 'Mbwana Samatta', clue: 'Tanzania · Taifa Stars striker & Belgian champion', wikiTitle: 'Mbwana Samatta', source: 'wikipedia', isFootballer: true, isPerson: true, gender: 'man' },
    { id: 'tff-11', answer: 'Riyad Mahrez', clue: 'Algeria · AFCON champion & treble-winning winger', wikiTitle: 'Riyad Mahrez', source: 'wikipedia', isFootballer: true, isPerson: true, gender: 'man' },
    { id: 'tff-12', answer: 'Sébastien Haller', clue: 'Ivory Coast · 2023 AFCON Final match-winning scorer', wikiTitle: 'Sébastien Haller', source: 'wikipedia', isFootballer: true, isPerson: true, gender: 'man' },
    { id: 'tff-13', answer: 'Nick Woltemade', clue: 'Germany · Towering technical forward', wikiTitle: 'Nick Woltemade', source: 'wikipedia', isFootballer: true, isPerson: true, gender: 'man' },
    { id: 'tff-14', answer: 'Lucy Bronze', clue: 'England · Multi-Champions League winning right-back', wikiTitle: 'Lucy Bronze', source: 'wikipedia', isFootballer: true, isPerson: true, gender: 'woman' },
    { id: 'tff-15', answer: 'Alexia Putellas', clue: 'Spain · Two-time Ballon d’Or winner', wikiTitle: 'Alexia Putellas', source: 'wikipedia', isFootballer: true, isPerson: true, gender: 'woman' },
    { id: 'tff-16', answer: 'Sam Kerr', clue: 'Australia · Matildas all-time scoring star', wikiTitle: 'Sam Kerr', source: 'wikipedia', isFootballer: true, isPerson: true, gender: 'woman' },
    { id: 'tff-17', answer: 'Viktor Gyökeres', clue: 'Sweden · Powerful goalscoring striker', wikiTitle: 'Viktor Gyökeres', source: 'wikipedia', isFootballer: true, isPerson: true, gender: 'man' },
    { id: 'tff-18', answer: 'Asamoah Gyan', clue: 'Ghana · All-time leading African World Cup scorer', wikiTitle: 'Asamoah Gyan', source: 'wikipedia', isFootballer: true, isPerson: true, gender: 'man' },
    { id: 'tff-19', answer: 'Sulley Muntari', clue: 'Ghana · Inter Milan Champions League winner', wikiTitle: 'Sulley Muntari', source: 'wikipedia', isFootballer: true, isPerson: true, gender: 'man' },
    { id: 'tff-20', answer: 'Khadija Shaw', clue: 'Jamaica · Clinical Women’s Super League Golden Boot striker', wikiTitle: 'Khadija Shaw', source: 'wikipedia', isFootballer: true, isPerson: true, gender: 'woman' },
    { id: 'tff-21', answer: 'Roger Milla', clue: 'Cameroon · Iconic 1990 World Cup goalscorer', wikiTitle: 'Roger Milla', source: 'wikipedia', isFootballer: true, isPerson: true, gender: 'man' },
    { id: 'tff-22', answer: 'Abedi Pele', clue: 'Ghana · African football icon', wikiTitle: 'Abedi Pele', source: 'wikipedia', isFootballer: true, isPerson: true, gender: 'man' },
    { id: 'tff-23', answer: 'Salomon Kalou', clue: 'Ivory Coast · Chelsea & AFCON champion forward', wikiTitle: 'Salomon Kalou', source: 'wikipedia', isFootballer: true, isPerson: true, gender: 'man' },
    { id: 'tff-24', answer: 'Benni McCarthy', clue: 'South Africa · Champions League winner', wikiTitle: 'Benni McCarthy', source: 'wikipedia', isFootballer: true, isPerson: true, gender: 'man' },
  ],
  'tour-logos-brands': [
    { id: 'tlb-1', answer: 'Kubernetes', clue: 'Blue seven-spoke ship wheel container orchestration', slug: 'kubernetes', source: 'simpleicon' },
    { id: 'tlb-2', answer: 'Docker', clue: 'Blue whale container software', slug: 'docker', source: 'simpleicon' },
    { id: 'tlb-3', answer: 'React', clue: 'Glowing atomic orbit frontend UI library', slug: 'react', source: 'simpleicon' },
    { id: 'tlb-4', answer: 'TypeScript', clue: 'Blue TS typed JavaScript language', slug: 'typescript', source: 'simpleicon' },
    { id: 'tlb-5', answer: 'Supabase', clue: 'Emerald lightning Postgres & auth cloud', slug: 'supabase', source: 'simpleicon' },
    { id: 'tlb-6', answer: 'Uber', clue: 'Global ride-hailing network', slug: 'uber', source: 'simpleicon', maskMode: 'wordmark-blur' },
    { id: 'tlb-7', answer: 'PostgreSQL', clue: 'Slonik blue elephant database engine', slug: 'postgresql', source: 'simpleicon' },
    { id: 'tlb-8', answer: 'MongoDB', clue: 'Green leaf NoSQL document database', slug: 'mongodb', source: 'simpleicon' },
    { id: 'tlb-9', answer: 'Stripe', clue: 'Online internet payments platform', slug: 'stripe', source: 'simpleicon', maskMode: 'wordmark-blur' },
    { id: 'tlb-10', answer: 'Vercel', clue: 'Black triangle web cloud platform', slug: 'vercel', source: 'simpleicon' },
    { id: 'tlb-11', answer: 'Cloudflare', clue: 'Orange cloud web security & CDN', slug: 'cloudflare', source: 'simpleicon' },
    { id: 'tlb-12', answer: 'Python', clue: 'Blue & yellow twin-snake language', slug: 'python', source: 'simpleicon' },
    { id: 'tlb-13', answer: 'Redis', clue: 'Red stacked cubes in-memory data store', slug: 'redis', source: 'simpleicon' },
    { id: 'tlb-14', answer: 'Tailwind CSS', clue: 'Teal twin wave utility CSS framework', slug: 'tailwindcss', source: 'simpleicon' },
    { id: 'tlb-15', answer: 'Wikipedia', clue: 'Free open online encyclopedia globe', slug: 'wikipedia', source: 'simpleicon' },
    { id: 'tlb-16', answer: 'Rust', clue: 'Cogwheel systems programming language', slug: 'rust', source: 'simpleicon' },
    { id: 'tlb-17', answer: 'Slack', clue: 'Colorful team workspace hashmark', slug: 'slack', source: 'simpleicon' },
    { id: 'tlb-18', answer: 'Trello', clue: 'Visual project Kanban board app', slug: 'trello', source: 'simpleicon' },
    { id: 'tlb-19', answer: 'Shopee', clue: 'Orange S shopping bag marketplace', slug: 'shopee', source: 'simpleicon' },
    { id: 'tlb-20', answer: 'WordPress', clue: 'Encircled W website publishing platform', slug: 'wordpress', source: 'simpleicon' },
    { id: 'tlb-21', answer: 'Mastercard', clue: 'Overlapping red & orange payment circles', slug: 'mastercard', source: 'simpleicon' },
    { id: 'tlb-22', answer: 'PayPal', clue: 'Double-P digital payments wallet', slug: 'paypal', source: 'simpleicon' },
    { id: 'tlb-23', answer: 'FedEx', clue: 'Global express parcel carrier', slug: 'fedex', source: 'simpleicon', maskMode: 'wordmark-blur' },
    { id: 'tlb-24', answer: 'DHL', clue: 'Red & yellow international courier', slug: 'dhl', source: 'simpleicon', maskMode: 'wordmark-blur' },
  ],
  'tour-world-places': [
    { id: 'twp-1', answer: 'Neuschwanstein Castle', clue: 'Fairytale Bavarian Alpine palace · Germany', wikiTitle: 'Neuschwanstein Castle', source: 'wikipedia' },
    { id: 'twp-2', answer: 'Iguazu Falls', clue: '275 cascading waterfalls between Argentina & Brazil', wikiTitle: 'Iguazu Falls', source: 'wikipedia' },
    { id: 'twp-3', answer: 'Masai Mara', clue: 'Great Wildebeest Migration reserve · Kenya', wikiTitle: 'Maasai Mara', source: 'wikipedia' },
    { id: 'twp-4', answer: 'Serengeti', clue: 'Vast savanna wildlife plain · Tanzania', wikiTitle: 'Serengeti', source: 'wikipedia' },
    { id: 'twp-5', answer: 'Ngorongoro Crater', clue: 'Giant volcanic caldera wildlife haven', wikiTitle: 'Ngorongoro Conservation Area', source: 'wikipedia' },
    { id: 'twp-6', answer: 'Mont-Saint-Michel', clue: 'Tidal island abbey off Normandy · France', wikiTitle: 'Mont-Saint-Michel', source: 'wikipedia' },
    { id: 'twp-7', answer: 'Salar de Uyuni', clue: 'World’s largest mirror salt flat · Bolivia', wikiTitle: 'Salar de Uyuni', source: 'wikipedia' },
    { id: 'twp-8', answer: 'Acropolis of Rhodes', clue: 'Sunlit coastal cliffs & Lindos ruins · Greece', wikiTitle: 'Lindos', source: 'wikipedia' },
    { id: 'twp-9', answer: 'Zhangjiajie', clue: 'Towering sandstone mist pillars · China', wikiTitle: 'Zhangjiajie National Forest Park', source: 'wikipedia' },
    { id: 'twp-10', answer: 'Teotihuacan', clue: 'Ancient Pyramids of the Sun & Moon · Mexico', wikiTitle: 'Teotihuacan', source: 'wikipedia' },
    { id: 'twp-11', answer: 'Grand Canyon', clue: 'Mile-deep Arizona river gorge · USA', wikiTitle: 'Grand Canyon', source: 'wikipedia' },
    { id: 'twp-12', answer: 'Niagara Falls', clue: 'Thundering waterfalls between USA & Canada', wikiTitle: 'Niagara Falls', source: 'wikipedia' },
    { id: 'twp-13', answer: 'Mount Everest', clue: 'Highest peak on Earth · Himalayas', wikiTitle: 'Mount Everest', source: 'wikipedia' },
    { id: 'twp-14', answer: 'Fort Jesus', clue: '16th-century coastal stone fort · Mombasa', wikiTitle: 'Fort Jesus', source: 'wikipedia' },
    { id: 'twp-15', answer: 'Lamu Old Town', clue: 'UNESCO Swahili stone town · Kenya coast', wikiTitle: 'Lamu', source: 'wikipedia' },
    { id: 'twp-16', answer: 'Goree Island', clue: 'Historic island off Dakar coast · Senegal', wikiTitle: 'Gorée', source: 'wikipedia' },
    { id: 'twp-17', answer: 'Blyde River Canyon', clue: 'Lush green canyon & Three Rondavels · South Africa', wikiTitle: 'Blyde River Canyon', source: 'wikipedia' },
    { id: 'twp-18', answer: 'Okavango Delta', clue: 'Lush inland river delta · Botswana', wikiTitle: 'Okavango Delta', source: 'wikipedia' },
    { id: 'twp-19', answer: 'Alhambra', clue: 'Moorish hilltop palace overlooking Granada · Spain', wikiTitle: 'Alhambra', source: 'wikipedia' },
    { id: 'twp-20', answer: 'Santorini', clue: 'Whitewashed caldera cliffs · Greece', wikiTitle: 'Santorini', source: 'wikipedia' },
    { id: 'twp-21', answer: 'Banff National Park', clue: 'Turquoise glacial lakes in the Canadian Rockies', wikiTitle: 'Banff National Park', source: 'wikipedia' },
    { id: 'twp-22', answer: 'Giant’s Causeway', clue: 'Hexagonal basalt columns · Northern Ireland', wikiTitle: "Giant's Causeway", source: 'wikipedia' },
    { id: 'twp-23', answer: 'Pamukkale', clue: 'White travertine thermal pools · Turkey', wikiTitle: 'Pamukkale', source: 'wikipedia' },
    { id: 'twp-24', answer: 'Lalibela', clue: 'Rock-hewn medieval churches · Ethiopia', wikiTitle: 'Lalibela', source: 'wikipedia' },
  ],
  'tour-wild-earth': [
    { id: 'twe-1', answer: 'Clouded Leopard', clue: 'Tree-climbing wild cat with cloud-shaped spots · Asia', wikiTitle: 'Clouded leopard', source: 'wikipedia' },
    { id: 'twe-2', answer: 'Okapi', clue: 'Zebra-striped rainforest relative of the giraffe', wikiTitle: 'Okapi', source: 'wikipedia' },
    { id: 'twe-3', answer: 'Serval', clue: 'Long-legged big-eared African wild cat', wikiTitle: 'Serval', source: 'wikipedia' },
    { id: 'twe-4', answer: 'Caracal', clue: 'Tufted-ear leaping wild cat', wikiTitle: 'Caracal', source: 'wikipedia' },
    { id: 'twe-5', answer: 'Kudu', clue: 'Spiral-horned African woodland antelope', wikiTitle: 'Greater kudu', source: 'wikipedia' },
    { id: 'twe-6', answer: 'Oryx', clue: 'Long-spear-horned desert antelope', wikiTitle: 'Gemsbok', source: 'wikipedia' },
    { id: 'twe-7', answer: 'Dik-dik', clue: 'Miniature big-eyed East African antelope', wikiTitle: 'Dik-dik', source: 'wikipedia' },
    { id: 'twe-8', answer: 'Baboon', clue: 'Social terrestrial Old World monkey', wikiTitle: 'Olive baboon', source: 'wikipedia' },
    { id: 'twe-9', answer: 'Colobus Monkey', clue: 'Black-and-white fluffy-tailed forest monkey', wikiTitle: 'Mantled guereza', source: 'wikipedia' },
    { id: 'twe-10', answer: 'Fennec Fox', clue: 'Giant-eared desert fox of North Africa', wikiTitle: 'Fennec fox', source: 'wikipedia' },
    { id: 'twe-11', answer: 'Honey Badger', clue: 'Fearless tough-skinned mustelid', wikiTitle: 'Honey badger', source: 'wikipedia' },
    { id: 'twe-12', answer: 'Crowned Crane', clue: 'Golden-crested national bird of Uganda', wikiTitle: 'Grey crowned crane', source: 'wikipedia' },
    { id: 'twe-13', answer: 'Lilac-breasted Roller', clue: 'Rainbow-feathered bird of Kenyan savannas', wikiTitle: 'Lilac-breasted roller', source: 'wikipedia' },
    { id: 'twe-14', answer: 'African Fish Eagle', clue: 'Distinctive call echoing across Rift lakes', wikiTitle: 'African fish eagle', source: 'wikipedia' },
    { id: 'twe-15', answer: 'Marabou Stork', clue: 'Tall bald scavenging wading bird', wikiTitle: 'Marabou stork', source: 'wikipedia' },
    { id: 'twe-16', answer: 'Beluga Whale', clue: 'All-white vocal Arctic whale', wikiTitle: 'Beluga whale', source: 'wikipedia' },
    { id: 'twe-17', answer: 'Hammerkop', clue: 'Hammer-headed bird famous for giant nests', wikiTitle: 'Hamerkop', source: 'wikipedia' },
    { id: 'twe-18', answer: 'African Wild Dog', clue: 'Painted pack hunter of savannas', wikiTitle: 'African wild dog', source: 'wikipedia' },
    { id: 'twe-19', answer: 'Aardvark', clue: 'Long-snouted nocturnal termite hunter', wikiTitle: 'Aardvark', source: 'wikipedia' },
    { id: 'twe-20', answer: 'Axolotl', clue: 'Smiling aquatic Mexican salamander', wikiTitle: 'Axolotl', source: 'wikipedia' },
    { id: 'twe-21', answer: 'Quokka', clue: 'Cheerful little marsupial of Western Australia', wikiTitle: 'Quokka', source: 'wikipedia' },
    { id: 'twe-22', answer: 'Mandrill', clue: 'Brightly colored-face rainforest primate', wikiTitle: 'Mandrill', source: 'wikipedia' },
    { id: 'twe-23', answer: 'Leafy Seadragon', clue: 'Leafy camouflaged cousin of the seahorse', wikiTitle: 'Leafy seadragon', source: 'wikipedia' },
    { id: 'twe-24', answer: 'Gerenuk', clue: 'Long-necked antelope that stands to browse', wikiTitle: 'Gerenuk', source: 'wikipedia' },
  ],
  'tour-flags-territories': [
    { id: 'tft-1', answer: 'Zanzibar', clue: 'Indian Ocean spice archipelago · Tanzania', wikiTitle: 'Flag of Zanzibar', source: 'wikipedia' },
    { id: 'tft-2', answer: 'California', clue: 'Bear Republic state flag · USA', iso2: 'us-ca', source: 'flag' },
    { id: 'tft-3', answer: 'Texas', clue: 'Lone Star state flag · USA', iso2: 'us-tx', source: 'flag' },
    { id: 'tft-4', answer: 'New York', clue: 'Empire State banner · USA', iso2: 'us-ny', source: 'flag' },
    { id: 'tft-5', answer: 'Florida', clue: 'Sunshine State red saltire · USA', iso2: 'us-fl', source: 'flag' },
    { id: 'tft-6', answer: 'Hawaii', clue: 'Aloha State Pacific banner · USA', iso2: 'us-hi', source: 'flag' },
    { id: 'tft-7', answer: 'Alaska', clue: 'Big Dipper & North Star flag · USA', iso2: 'us-ak', source: 'flag' },
    { id: 'tft-8', answer: 'Scotland', clue: 'Blue & white St Andrew’s Saltire', iso2: 'gb-sct', source: 'flag' },
    { id: 'tft-9', answer: 'Wales', clue: 'Red Dragon banner on green & white', iso2: 'gb-wls', source: 'flag' },
    { id: 'tft-10', answer: 'Northern Ireland', clue: 'Red hand of Ulster banner', iso2: 'gb-nir', source: 'flag' },
    { id: 'tft-11', answer: 'Puerto Rico', clue: 'Caribbean island commonwealth · Single star', iso2: 'pr', source: 'flag' },
    { id: 'tft-12', answer: 'Bermuda', clue: 'Pink-sand Atlantic territory', iso2: 'bm', source: 'flag' },
    { id: 'tft-13', answer: 'Aruba', clue: 'Turquoise Caribbean island with yellow stripes', iso2: 'aw', source: 'flag' },
    { id: 'tft-14', answer: 'Curaçao', clue: 'Dutch Caribbean island with twin white stars', iso2: 'cw', source: 'flag' },
    { id: 'tft-15', answer: 'Cayman Islands', clue: 'Western Caribbean sea-turtle crest territory', iso2: 'ky', source: 'flag' },
    { id: 'tft-16', answer: 'Greenland', clue: 'Red & white Arctic circle horizon banner', iso2: 'gl', source: 'flag' },
    { id: 'tft-17', answer: 'Faroe Islands', clue: 'North Atlantic Nordic cross archipelago', iso2: 'fo', source: 'flag' },
    { id: 'tft-18', answer: 'Hong Kong', clue: 'White five-petal bauhinia flower on red', iso2: 'hk', source: 'flag' },
    { id: 'tft-19', answer: 'Macau', clue: 'Lotus flower & stars on teal green', iso2: 'mo', source: 'flag' },
    { id: 'tft-20', answer: 'Guam', clue: 'Mariana archipelago palm & beach oval', iso2: 'gu', source: 'flag' },
    { id: 'tft-21', answer: 'French Polynesia', clue: 'Outrigger canoe & sunburst over Pacific waves', iso2: 'pf', source: 'flag' },
    { id: 'tft-22', answer: 'Jersey', clue: 'Channel Island red saltire & three lions crest', iso2: 'je', source: 'flag' },
    { id: 'tft-23', answer: 'Gibraltar', clue: 'Red castle & golden key on white & red', iso2: 'gi', source: 'flag' },
    { id: 'tft-24', answer: 'Isle of Man', clue: 'Three-legged triskelion banner', iso2: 'im', source: 'flag' },
  ],
};
