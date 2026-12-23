import coin from '../arms/coin.webp?url';

/** A coin of the purse, beside every sum of them. */
export const Coin = ({ size = 24 }: { size?: number }) => <img src={coin} alt="" width={size} height={size} draggable={false} className="block shrink-0 max-w-none" />;
