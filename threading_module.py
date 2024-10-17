import threading

class SharedResource:
    def __init__(self):
        self._resource = 0
        self._lock = threading.Lock()

    def increment(self):
        with self._lock:
            self._resource += 1
            return self._resource

    def decrement(self):
        with self._lock:
            self._resource -= 1
            return self._resource

    def get_value(self):
        with self._lock:
            return self._resource

def worker_increment(shared_resource, iterations):
    for _ in range(iterations):
        shared_resource.increment()

def worker_decrement(shared_resource, iterations):
    for _ in range(iterations):
        shared_resource.decrement()

def main():
    shared_resource = SharedResource()
    iterations = 1000

    thread1 = threading.Thread(target=worker_increment, args=(shared_resource, iterations))
    thread2 = threading.Thread(target=worker_decrement, args=(shared_resource, iterations))

    thread1.start()
    thread2.start()

    thread1.join()
    thread2.join()

    print(f"Final value of shared resource: {shared_resource.get_value()}")

if __name__ == "__main__":
    main()