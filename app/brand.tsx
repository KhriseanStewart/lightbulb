"use client";
import { createContext, useContext } from "react";
import { APP_NAME } from "@/lib/accounts";

export const Brand = createContext({ server: APP_NAME, personal: "", name: APP_NAME });
export const useBrand = () => useContext(Brand);
