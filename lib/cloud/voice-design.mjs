export const designs = [
  {
    role:'Xy',
    text:"Mama, look! My ears are still spinning! Maybe we'll learn a new dance today! What if I forget? Wait. Where do my paws go?",
    performer:'An adult female animation actor playing an expressive little bunny.',
    options:[
      ['Curious','Light, round vowels. Let the first thought tumble into the next. A quick breath catches before the worried question.'],
      ['Giggly','A bright, bouncing lilt. Laugh softly through the word spinning, then let the confidence drain away into a tiny puzzled pause.'],
      ['Tender','A soft, clear, intimate sound. Start with quiet delight, then hesitate as if confiding a secret to a friend.']
    ]
  },
  {
    role:'Mimi',
    text:"No peeking! My family will be so excited! Are you okay, Xy? I'll say ‘Together!’ Then follow my arms. Together!",
    performer:'An adult female animation actor playing a lively mouse.',
    options:[
      ['Mischievous','Crisp consonants, a quick conspiratorial hush and a sudden delighted burst. Give the last cue a proud little bounce.'],
      ['Sunny','Musical upward inflections and a smile in the vowels. Let the concern interrupt the excitement, then give a clear cheerful cue.'],
      ['Best friend','Chatty, slightly raspy and spontaneous. Lean closer on the worried question. Make the last word an invitation to play.']
    ]
  },
  {
    role:'Tully',
    text:"It's a surprise! We'll be there together. I miss steps too. And I'll keep the beat! Tap, tap, tap. Even the tricky bit!",
    performer:'An adult animation actor playing a bashful turtle with boyish comic timing.',
    options:[
      ['Shy','Light, rounded tone. Start tentatively, admit the missed steps with a small breath, then grow quietly proud as the rhythm clicks.'],
      ['Funny','Dry, nimble delivery with a slight nose resonance. Pause for a beat before the confession and sound delighted by the final discovery.'],
      ['Steady','Gentle and bright with an easy conversational rhythm. Keep the taps evenly spaced and land the last phrase with a grin.']
    ]
  },
  {
    role:'Lumi',
    text:"Hello, little dancer! I'm Lumi. Why so worried? Want to try my flower trick? Smell the flower. Breathe in slowly.",
    performer:'An adult female animation actor playing a tiny luminous firefly.',
    options:[
      ['Sparkling','Bright, bell-like clarity with quick, curious questions. Ease naturally into a longer exhale at the end.'],
      ['Cozy','A soft, close, airy tone with a warm audible smile. Give the listener room to answer before suggesting the trick.'],
      ['Playful','A buoyant flutter in the greeting, a curious tilt on flower trick, then slow down gently as if demonstrating the breath.']
    ]
  }
];
export function designRequest(role,index) {
  const entry=designs.find(d=>d.role===role);
  if(!entry || !Number.isInteger(index) || index<0 || index>2) throw Error('Unknown audition');
  return {model_id:'eleven_ttv_v3',text:entry.text,voice_description:
    [entry.performer,entry.options[index][1],'Natural conversational American English. Clean dry studio recording, no pitch effects.'].join(' ')};
}
