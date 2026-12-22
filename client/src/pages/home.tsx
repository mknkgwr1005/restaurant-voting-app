import { useState } from "react";

export const Home = () => {
  const [test, setTest] = useState("hello");

  return <div>{test}</div>;
};
