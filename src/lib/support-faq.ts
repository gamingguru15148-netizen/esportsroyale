export type SupportFaqItem = {
  id: string;
  question: string;
  answer: string;
};

export const SUPPORT_FAQ: SupportFaqItem[] = [
  {
    id: "add-coins",
    question: "How do I add Royal Coins?",
    answer:
      "Open Wallet and tap Add Coins. Pick an instant top-up of ₹10, ₹30 or ₹50, enter any custom amount, and apply an active offer for bonus coins — for example, top up ₹50 and get 5 extra Royal Coins. Pay over UPI through SpacePay and your Royal Coins, plus any offer bonus, are credited automatically once the payment is confirmed. You can also pay to the manual UPI QR and upload a screenshot of the payment; those top-ups are added after an admin review.",
  },
  {
    id: "withdraw-coins",
    question: "How do I withdraw my Royal Coins?",
    answer:
      "Only your winnings can be withdrawn — Royal Coins you added yourself stay in your wallet for entry fees. Open Wallet, tap Withdraw, enter your UPI ID and an amount of at least 30 Royal Coins. You can have one withdrawal pending at a time, and payouts reach your UPI within 24 hours. If a withdrawal is rejected, the coins return to your winnings balance.",
  },
  {
    id: "game-uid",
    question: "Why do I need to add my Game UID and in-game name?",
    answer:
      "Your Game UID and in-game name let admins find your Free Fire account, confirm match results and send prizes to the right player. Add or edit them on Profile. Your UID must be 6 to 15 digits and can only be linked to one Esports Royale account.",
  },
  {
    id: "join-tournament",
    question: "How do I join a tournament?",
    answer:
      "Open Play → Tournaments and tap Enter Match on any tournament with registration open. Confirm your Game UID and in-game name, and the entry fee is deducted from your Royal Coins as your slot locks. Room details unlock before the match starts.",
  },
  {
    id: "create-challenge",
    question: "How do I create a challenge?",
    answer:
      "Open Play → Challenges and tap Create Challenge. Choose your mode, team size and rules, set an entry fee of at least 5 Royal Coins, then share it so another player can join. Once the match is settled, the winner receives 90% of the entry-fee pot.",
  },
  {
    id: "redeem-code",
    question: "How do I redeem a code?",
    answer:
      "Open Rewards and tap Redeem Code, then enter the code exactly as it was shared with you. Some codes have a limited number of claims or need a minimum approved top-up first, so redeem as soon as you get one.",
  },
  {
    id: "referrals",
    question: "How do referrals work?",
    answer:
      "Open Refer to see your personal referral code and share link. Your friend enters your code when they sign up. Once their first top-up of at least 10 Royal Coins is approved, you both receive bonus Royal Coins. Referrals that look suspicious may be held for manual review.",
  },
  {
    id: "change-password",
    question: "How do I change my password?",
    answer:
      "Open Profile, tap Change Password, enter your current password and then your new one. Passwords must be at least 8 characters long and include a number.",
  },
  {
    id: "logged-out",
    question: "Why was I logged out?",
    answer:
      "Each login lasts seven days for your security. If you signed in on another device, cleared your browser data or tapped Sign Out on Profile, you will need to log in again with your email and password.",
  },
  {
    id: "topup-pending",
    question: "What if my top-up hasn't arrived yet?",
    answer:
      "SpacePay UPI top-ups are credited automatically once the payment is confirmed. Manual UPI payments are verified by an admin and can take a little longer. If your coins still haven't arrived, message support with your payment screenshot and the amount you paid.",
  },
  {
    id: "withdrawal-rejected",
    question: "My withdrawal was rejected — what now?",
    answer:
      "Your Royal Coins are returned to your wallet and count as winnings again, so you can request a new withdrawal with the correct UPI ID. If you're not sure why it was rejected, contact support and we'll check.",
  },
  {
    id: "room-details",
    question: "Where do I see my match room details?",
    answer:
      "Room ID and password appear on the match you joined and unlock before the match starts. Only players with a locked slot can see them.",
  },
];

export function supportFaqJsonLd(items: SupportFaqItem[] = SUPPORT_FAQ) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: { "@type": "Answer", text: item.answer },
    })),
  };
}
