import type { Lang } from "./api";

const T = {
  appName: { ta: "நம்ம ஊரு", en: "Namma Ooru" },
  tagline: { ta: "படிவத்தைப் பேசுங்கள். நிராகரிப்புக்கு முன்பே தவறுகளைத் திருத்துங்கள்.", en: "Speak your form. Catch mistakes before rejection." },
  chooseLang: { ta: "மொழியைத் தேர்ந்தெடுங்கள்", en: "Choose your language" },
  continue: { ta: "தொடரவும்", en: "Continue" },
  back: { ta: "பின் செல்", en: "Back" },
  next: { ta: "அடுத்து", en: "Next" },
  retry: { ta: "மீண்டும் முயற்சி", en: "Try again" },
  cancel: { ta: "ரத்து", en: "Cancel" },
  save: { ta: "சேமி", en: "Save" },
  loading: { ta: "காத்திருங்கள்…", en: "Please wait…" },
  logout: { ta: "வெளியேறு", en: "Log out" },
  // login
  loginTitle: { ta: "உள்நுழைய", en: "Log in" },
  phoneLabel: { ta: "கைபேசி எண்", en: "Mobile number" },
  sendOtp: { ta: "OTP அனுப்பு", en: "Send OTP" },
  otpLabel: { ta: "உங்களுக்கு வந்த 6 இலக்க OTP", en: "6-digit OTP you received" },
  verify: { ta: "சரிபார்", en: "Verify" },
  useEmail: { ta: "மின்னஞ்சல் மூலம் உள்நுழைய", en: "Log in with email instead" },
  usePhone: { ta: "கைபேசி மூலம் உள்நுழைய", en: "Log in with mobile instead" },
  email: { ta: "மின்னஞ்சல்", en: "Email" },
  password: { ta: "கடவுச்சொல்", en: "Password" },
  officerLink: { ta: "அலுவலர் உள்நுழைவு", en: "Officer login" },
  wrongOtp: { ta: "OTP தவறு. மீண்டும் முயற்சிக்கவும்.", en: "Wrong OTP. Please try again." },
  // members
  whoIsUsing: { ta: "யார் பயன்படுத்துகிறார்கள்?", en: "Who is using the phone?" },
  addMember: { ta: "+ குடும்ப உறுப்பினரைச் சேர்", en: "+ Add family member" },
  memberName: { ta: "பெயர்", en: "Name" },
  newPin: { ta: "4 இலக்க PIN தேர்ந்தெடுங்கள்", en: "Choose a 4-digit PIN" },
  enterPin: { ta: "PIN-ஐ உள்ளிடுங்கள்", en: "Enter PIN" },
  locked: { ta: "பூட்டப்பட்டது", en: "Locked" },
  pinHint: { ta: "இந்த PIN இவரின் விண்ணப்பங்களைப் பாதுகாக்கும்.", en: "This PIN keeps this person's applications private." },
  // home
  hello: { ta: "வணக்கம்", en: "Hello" },
  newApplication: { ta: "புதிய விண்ணப்பம்", en: "New application" },
  whichService: { ta: "என்ன சேவை வேண்டும்?", en: "Which service do you need?" },
  myApplications: { ta: "என் விண்ணப்பங்கள்", en: "My applications" },
  switchMember: { ta: "நபரை மாற்று", en: "Switch person" },
  none: { ta: "இன்னும் விண்ணப்பங்கள் இல்லை", en: "No applications yet" },
  esevai: { ta: "இ-சேவை மையத்தில் சமர்ப்பிக்க சரிபார்த்த ஆவணத் தொகுப்பு", en: "Checked document pack for the e-Sevai centre" },
  // questions
  question: { ta: "கேள்வி", en: "Question" },
  of: { ta: "/", en: "of" },
  tapToSpeak: { ta: "பேச தொடுங்கள்", en: "Tap to speak" },
  listening: { ta: "கேட்கிறோம்… முடிந்ததும் தொடுங்கள்", en: "Listening… tap when done" },
  thinking: { ta: "புரிந்துகொள்கிறோம்…", en: "Understanding…" },
  heard: { ta: "நாங்கள் கேட்டது", en: "We heard" },
  isRight: { ta: "சரியா?", en: "Is this right?" },
  yesRight: { ta: "சரி", en: "Correct" },
  change: { ta: "மாற்று", en: "Change" },
  typeInstead: { ta: "தட்டச்சு செய்ய", en: "Type instead" },
  typeAnswer: { ta: "பதிலைத் தட்டச்சு செய்யுங்கள்", en: "Type your answer" },
  readAloud: { ta: "படித்துக் காட்டு", en: "Read aloud" },
  micError: { ta: "மைக் வேலை செய்யவில்லை. தட்டச்சு செய்யுங்கள்.", en: "Microphone didn't work. Please type." },
  // documents
  documents: { ta: "ஆவணங்கள்", en: "Documents" },
  docsIntro: { ta: "ஒவ்வொரு ஆவணத்தையும் படம் எடுங்கள். ஆதார் கட்டாயம்.", en: "Take a photo of each document. Aadhaar is required." },
  cameraDenied: { ta: "கேமரா அனுமதி தேவை. அமைப்புகளில் கேமராவை அனுமதிக்கவும்.", en: "Camera permission is needed. Please allow the camera in Settings." },
  takePhoto: { ta: "படம் எடு", en: "Take photo" },
  retake: { ta: "மீண்டும் எடு", en: "Retake" },
  useAnyway: { ta: "இதையே பயன்படுத்து", en: "Use anyway" },
  reading: { ta: "ஆவணத்தைப் படிக்கிறோம்…", en: "Reading the document…" },
  readFromDoc: { ta: "ஆவணத்திலிருந்து படித்தது", en: "Read from the document" },
  fixField: { ta: "தவறு இருந்தால் திருத்துங்கள்", en: "Fix anything that was read wrongly" },
  required: { ta: "கட்டாயம்", en: "Required" },
  optional: { ta: "இருந்தால்", en: "If you have it" },
  blur: { ta: "படம் மங்கலாக உள்ளது. கையை அசைக்காமல் மீண்டும் எடுங்கள்.", en: "Photo is blurry. Hold still and take it again." },
  dark: { ta: "படம் இருட்டாக உள்ளது. வெளிச்சத்தில் எடுங்கள்.", en: "Photo is too dark. Move to better light." },
  glare: { ta: "ஒளி பிரதிபலிக்கிறது. சாய்த்து எடுங்கள்.", en: "There is glare. Tilt the card and try again." },
  duplicate: { ta: "இந்தப் படம் வேறு கணக்கில் ஏற்கனவே உள்ளது. அலுவலர் சரிபார்ப்பார்.", en: "This photo was used by another account. The officer will check it." },
  checkNow: { ta: "சரிபார்", en: "Check my details" },
  needAadhaar: { ta: "முதலில் ஆதார் படம் எடுங்கள்.", en: "Please add your Aadhaar photo first." },
  // check
  checkTitle: { ta: "சமர்ப்பிக்கும் முன் சரிபார்ப்பு", en: "Check before you apply" },
  allGood: { ta: "எல்லா விவரங்களும் பொருந்துகின்றன", en: "All your details match" },
  toFix: { ta: "சரிபார்க்க வேண்டியவை", en: "Things to check" },
  same: { ta: "ஒன்றே", en: "Same" },
  probably_same: { ta: "பெரும்பாலும் ஒன்றே", en: "Probably same" },
  different: { ta: "வேறுபடுகிறது", en: "Different" },
  low_confidence: { ta: "தெளிவில்லை", en: "Unclear" },
  correctionPath: { ta: "எப்படித் திருத்துவது", en: "How to fix it" },
  goTo: { ta: "செல்ல வேண்டிய இடம்", en: "Where to go" },
  fixAnswers: { ta: "பதில்களைத் திருத்து", en: "Fix my answers" },
  fixDocs: { ta: "ஆவணங்களைத் திருத்து", en: "Fix my documents" },
  submitAnyway: { ta: "இருந்தாலும் சமர்ப்பி", en: "Submit anyway" },
  continueSubmit: { ta: "சமர்ப்பிக்கத் தொடரவும்", en: "Continue to submit" },
  officerDecides: { ta: "இது குறிப்பு மட்டுமே. முடிவு எடுப்பது அதிகாரியே.", en: "This is only a flag. The officer decides." },
  // submit
  declaration: { ta: "உறுதிமொழி", en: "Declaration" },
  declText: {
    ta: "இந்த ஆவணங்கள் என்னுடையவை, உண்மையானவை என்று உறுதியளிக்கிறேன். இவற்றை என் உள்ளாட்சி அமைப்பு சரிபார்க்க ஒப்புதல் அளிக்கிறேன். முடிவுக்குப் பின் படங்கள் நீக்கப்படும்.",
    en: "I confirm these documents are mine and genuine. I agree that my local body may check them. Photos are deleted after the decision.",
  },
  agree: { ta: "ஒப்புக்கொள்கிறேன்", en: "I agree" },
  submit: { ta: "சமர்ப்பி", en: "Submit" },
  submitted: { ta: "சமர்ப்பிக்கப்பட்டது", en: "Submitted" },
  refNo: { ta: "விண்ணப்ப எண்", en: "Reference number" },
  keepRef: { ta: "இந்த எண்ணை வைத்துக்கொள்ளுங்கள். முடிவு தமிழில் படித்துக் காட்டப்படும்.", en: "Keep this number. You will hear the decision here." },
  packReady: { ta: "ஆவணத் தொகுப்பு தயார். இ-சேவை மையத்திற்கு எடுத்துச் செல்லுங்கள்.", en: "Document pack ready. Take it to the e-Sevai centre." },
  home: { ta: "முகப்பு", en: "Home" },
  // statuses
  st_draft: { ta: "வரைவு", en: "Draft" },
  st_submitted: { ta: "பரிசீலனையில்", en: "Under review" },
  st_pack_ready: { ta: "தொகுப்பு தயார்", en: "Pack ready" },
  st_approved: { ta: "ஒப்புதல் பெற்றது", en: "Approved" },
  st_returned: { ta: "திருப்பி அனுப்பப்பட்டது", en: "Returned" },
  continueDraft: { ta: "தொடரவும்", en: "Continue" },
  reopen: { ta: "திருத்தி மீண்டும் அனுப்பு", en: "Fix and resend" },
  deleteDraft: { ta: "நீக்கு", en: "Delete" },
  reasonLabel: { ta: "காரணம்", en: "Reason" },
  approvedMsg: { ta: "உங்கள் விண்ணப்பம் ஒப்புதல் பெற்றது.", en: "Your application has been approved." },
  // errors
  network: { ta: "இணைய இணைப்பு இல்லை. மீண்டும் முயற்சிக்கவும்.", en: "No internet connection. Please try again." },
  generic: { ta: "ஏதோ தவறு நடந்தது. மீண்டும் முயற்சிக்கவும்.", en: "Something went wrong. Please try again." },
} as const;

export type Key = keyof typeof T;

export function tr(lang: Lang, key: Key): string {
  return T[key][lang];
}

export const SOURCE: Record<string, { ta: string; en: string }> = {
  aadhaar: { ta: "ஆதார்", en: "Aadhaar" },
  ration_card: { ta: "குடும்ப அட்டை", en: "Ration card" },
  voter_id: { ta: "வாக்காளர் அட்டை", en: "Voter ID" },
  tax_receipt: { ta: "வரி ரசீது", en: "Tax receipt" },
  property_tax_record: { ta: "சொத்து வரி ஆவணம்", en: "Property tax record" },
  patta: { ta: "பட்டா", en: "Patta" },
  birth_certificate: { ta: "பிறப்புச் சான்று", en: "Birth certificate" },
  voice: { ta: "நீங்கள் சொன்னது", en: "You said" },
  typed: { ta: "நீங்கள் தட்டச்சு செய்தது", en: "You typed" },
};

export const OPTION: Record<string, { ta: string; en: string }> = {
  sale: { ta: "விற்பனை", en: "Sale" }, gift: { ta: "தானம்", en: "Gift" }, inheritance: { ta: "வாரிசு", en: "Inheritance" },
  other: { ta: "வேறு", en: "Other" }, yes: { ta: "ஆம்", en: "Yes" }, no: { ta: "இல்லை", en: "No" },
  residential: { ta: "குடியிருப்பு", en: "Residential" }, commercial: { ta: "வணிகம்", en: "Commercial" },
};

export const label = (map: Record<string, { ta: string; en: string }>, k: string, lang: Lang) =>
  map[k]?.[lang] ?? k.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
