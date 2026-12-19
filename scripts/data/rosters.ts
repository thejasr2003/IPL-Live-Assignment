/** Playing XIs used by the match simulator: batting order, and who bowls. */
export interface Roster {
  battingOrder: string[];
  bowlers: string[];
}

export const ROSTERS: Record<string, Roster> = {
  RCB: {
    battingOrder: ['Phil Salt', 'Virat Kohli', 'Rajat Patidar', 'Liam Livingstone', 'Jitesh Sharma', 'Tim David', 'Krunal Pandya', 'Bhuvneshwar Kumar', 'Josh Hazlewood', 'Yash Dayal', 'Suyash Sharma'],
    bowlers: ['Bhuvneshwar Kumar', 'Josh Hazlewood', 'Yash Dayal', 'Krunal Pandya', 'Suyash Sharma'],
  },
  CSK: {
    battingOrder: ['Ruturaj Gaikwad', 'Devon Conway', 'Rachin Ravindra', 'Shivam Dube', 'Ravindra Jadeja', 'MS Dhoni', 'Ravichandran Ashwin', 'Noor Ahmad', 'Khaleel Ahmed', 'Matheesha Pathirana', 'Anshul Kamboj'],
    bowlers: ['Khaleel Ahmed', 'Anshul Kamboj', 'Noor Ahmad', 'Ravindra Jadeja', 'Matheesha Pathirana', 'Ravichandran Ashwin'],
  },
  MI: {
    battingOrder: ['Rohit Sharma', 'Ryan Rickelton', 'Suryakumar Yadav', 'Tilak Varma', 'Hardik Pandya', 'Naman Dhir', 'Mitchell Santner', 'Deepak Chahar', 'Trent Boult', 'Jasprit Bumrah', 'Karn Sharma'],
    bowlers: ['Trent Boult', 'Deepak Chahar', 'Jasprit Bumrah', 'Hardik Pandya', 'Mitchell Santner', 'Karn Sharma'],
  },
  GT: {
    battingOrder: ['Shubman Gill', 'Sai Sudharsan', 'Jos Buttler', 'Shahrukh Khan', 'Rahul Tewatia', 'Rashid Khan', 'Washington Sundar', 'Sai Kishore', 'Mohammed Siraj', 'Prasidh Krishna', 'Arshad Khan'],
    bowlers: ['Mohammed Siraj', 'Arshad Khan', 'Prasidh Krishna', 'Rashid Khan', 'Sai Kishore'],
  },
};

/** Any other team gets placeholder names, so every pairing works. */
export function rosterFor(short: string): Roster {
  if (ROSTERS[short]) return ROSTERS[short];
  const battingOrder = Array.from({ length: 11 }, (_, i) => `${short} Batter ${i + 1}`);
  return { battingOrder, bowlers: battingOrder.slice(6) };
}
