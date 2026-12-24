package fr.cottavoz.contenu;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.ConfigurationPropertiesScan;

@SpringBootApplication
@ConfigurationPropertiesScan
public class ContenuApplication {
    public static void main(String[] args) {
        SpringApplication.run(ContenuApplication.class, args);
    }
}
