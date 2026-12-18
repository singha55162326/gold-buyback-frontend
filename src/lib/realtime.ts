'use client';

import { useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { io, type Socket } from 'socket.io-client';
import { getToken } from '@/lib/api';

/**
 * ຊ່ອງທາງ real-time ອັນດຽວສຳລັບທັງແອັບ.
 *
 * ແຕ່ລະໜ້າເປີດ socket ຂອງຕົນເອງກໍ່ໄດ້ ແຕ່ຈະໄດ້ຫຼາຍການເຊື່ອມຕໍ່ຕໍ່ຜູ້ໃຊ້ໜຶ່ງຄົນ
 * ທັງທີ່ server ສົ່ງ event ດຽວກັນໃຫ້ໝົດ. ອັນນີ້ເປັນ socket ດຽວ ນັບຜູ້ຟັງໄວ້
 * ແລະ ຕັດການເຊື່ອມຕໍ່ເມື່ອຜູ້ຟັງຄົນສຸດທ້າຍອອກໄປ.
 */
let socket: Socket | null = null;
let socketToken: string | null = null;
let listeners = 0;

function acquire(): Socket | null {
  const token = getToken();
  if (!token) return null;

  // ປ່ຽນຜູ້ໃຊ້ = ປ່ຽນ token: socket ເກົ່າຢູ່ຫ້ອງຂອງຄົນເກົ່າ ຈຶ່ງຕ້ອງສ້າງໃໝ່.
  if (socket && socketToken !== token) {
    socket.disconnect();
    socket = null;
    socketToken = null;
  }

  if (!socket) {
    const url = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';
    socket = io(`${url}/ws`, {
      auth: { token },
      transports: ['websocket', 'polling'],
      reconnection: true,
    });
    socketToken = token;
  }

  listeners += 1;
  return socket;
}

function release(): void {
  listeners = Math.max(0, listeners - 1);
  if (listeners === 0 && socket) {
    socket.disconnect();
    socket = null;
    socketToken = null;
  }
}

/**
 * ຕັດການເຊື່ອມຕໍ່ socket ທັນທີ (ໃຊ້ຕອນ logout / ປ່ຽນບັນຊີຜູ້ໃຊ້)
 * ເພື່ອບໍ່ໃຫ້ຫ້ອງຂອງຜູ້ໃຊ້ເກົ່າຄ້າງຢູ່.
 */
export function disconnectRealtime(): void {
  if (socket) {
    socket.disconnect();
    socket = null;
    socketToken = null;
  }
  listeners = 0;
}

/**
 * ແລ່ນ `onEvent` ທຸກຄັ້ງທີ່ server ແຈ້ງເຕືອນ ຫຼື ເມື່ອ socket ເຊື່ອມຕໍ່ຄືນຫຼັງສາຍຫຼຸດ.
 *
 * ໃຊ້ ref ພາຍໃນ ເພື່ອບໍ່ໃຫ້ inline callback ຂອງໜ້າຕ່າງໆ ເຮັດໃຫ້ socket
 * detach/re-attach ທຸກຮອບ render.
 */
export function useRealtime(onEvent: () => void): void {
  const onEventRef = useRef(onEvent);
  onEventRef.current = onEvent;

  useEffect(() => {
    const s = acquire();
    if (!s) return;

    const handler = () => {
      onEventRef.current();
    };

    s.on('notification', handler);
    // ຖ້າສາຍຫຼຸດແລ້ວຕໍ່ຄືນໃໝ່ → ໂຫຼດຂໍ້ມູນຄືນທັນທີເພື່ອເກັບ event ທີ່ອາດພາດໄປ.
    s.io.on('reconnect', handler);

    return () => {
      s.off('notification', handler);
      s.io.off('reconnect', handler);
      release();
    };
  }, []);
}

/**
 * ແບບທີ່ໃຊ້ຫຼາຍທີ່ສຸດ: ມີ event ມາ → ໂຫຼດ query ເຫຼົ່ານີ້ຄືນ.
 */
export function useRealtimeInvalidate(keys: readonly string[]): void {
  const queryClient = useQueryClient();
  const keysRef = useRef(keys);
  keysRef.current = keys;

  useRealtime(() => {
    for (const key of keysRef.current) {
      void queryClient.invalidateQueries({ queryKey: [key] });
    }
  });
}
